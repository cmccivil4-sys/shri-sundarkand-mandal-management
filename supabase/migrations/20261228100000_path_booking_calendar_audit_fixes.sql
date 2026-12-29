-- Path Booking and Calendar audit fixes. Staging-first; no Production changes.
BEGIN;

-- Preserve all existing Saturday slots as temple bookings.
ALTER TABLE public.path_booking_slots
  ADD COLUMN IF NOT EXISTS booking_type text NOT NULL DEFAULT 'TEMPLE';

ALTER TABLE public.path_booking_slots
  DROP CONSTRAINT IF EXISTS path_booking_slots_saturday;

ALTER TABLE public.path_booking_slots
  DROP CONSTRAINT IF EXISTS path_booking_slots_booking_type_date;

ALTER TABLE public.path_booking_slots
  ADD CONSTRAINT path_booking_slots_booking_type_date CHECK (
    (booking_type = 'TEMPLE' AND EXTRACT(ISODOW FROM service_date) = 6)
    OR (booking_type IN ('HOME', 'OTHER') AND EXTRACT(ISODOW FROM service_date) <> 6)
  );

ALTER TABLE public.path_booking_slots
  DROP CONSTRAINT IF EXISTS path_booking_slots_booking_type_valid;

ALTER TABLE public.path_booking_slots
  ADD CONSTRAINT path_booking_slots_booking_type_valid
  CHECK (booking_type IN ('TEMPLE', 'HOME', 'OTHER'));

CREATE INDEX IF NOT EXISTS path_booking_slots_type_date_idx
  ON public.path_booking_slots (mandal_id, booking_type, service_date, start_time)
  WHERE is_active = true;

-- Reuse the existing secure RPC validation, audit logging and conflict lock.
CREATE OR REPLACE FUNCTION public.create_path_booking(
  p_slot_id uuid,
  p_family_name text,
  p_mobile text,
  p_address text,
  p_special_instructions text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_slot public.path_booking_slots%ROWTYPE;
  v_booking_id uuid;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF p_family_name IS NULL OR length(btrim(p_family_name)) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'Valid family name is required.';
  END IF;
  IF p_mobile IS NULL OR length(regexp_replace(p_mobile, '[^0-9]', '', 'g')) NOT BETWEEN 10 AND 15 THEN
    RAISE EXCEPTION 'Valid mobile number is required.';
  END IF;
  IF p_address IS NULL OR length(btrim(p_address)) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'Complete address is required.';
  END IF;
  IF p_special_instructions IS NOT NULL AND length(p_special_instructions) > 2000 THEN
    RAISE EXCEPTION 'Special instructions are too long.';
  END IF;

  SELECT * INTO v_slot
  FROM public.path_booking_slots
  WHERE id = p_slot_id AND is_active = true
  FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Selected Path Booking slot is unavailable.'; END IF;
  IF NOT public.is_current_user_program_reader(v_slot.mandal_id) THEN
    RAISE EXCEPTION 'Approved Mandal access is required.';
  END IF;
  IF ((v_slot.service_date + v_slot.end_time) AT TIME ZONE 'Asia/Kolkata') <= now() THEN
    RAISE EXCEPTION 'Past booking times are not available.';
  END IF;

  INSERT INTO public.path_bookings (
    mandal_id, slot_id, booked_by, family_name, mobile, address, special_instructions
  ) VALUES (
    v_slot.mandal_id, v_slot.id, v_user_id, btrim(p_family_name),
    regexp_replace(p_mobile, '[^0-9]', '', 'g'), btrim(p_address),
    NULLIF(btrim(COALESCE(p_special_instructions, '')), '')
  )
  RETURNING id INTO v_booking_id;

  RETURN v_booking_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.review_path_booking(
  p_booking_id uuid,
  p_action text,
  p_new_slot_id uuid DEFAULT NULL,
  p_admin_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.path_bookings%ROWTYPE;
  v_slot public.path_booking_slots%ROWTYPE;
  v_old_slot public.path_booking_slots%ROWTYPE;
  v_buffer integer := 0;
  v_start timestamptz;
  v_end timestamptz;
  v_conflict boolean;
  v_action text := upper(btrim(COALESCE(p_action, '')));
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  SELECT * INTO v_booking FROM public.path_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Path Booking request not found.'; END IF;
  IF NOT public.is_current_user_account_manager(v_booking.mandal_id) THEN
    RAISE EXCEPTION 'Only Admin or Co-Admin can manage Path Bookings.';
  END IF;
  IF p_admin_notes IS NOT NULL AND length(p_admin_notes) > 2000 THEN
    RAISE EXCEPTION 'Admin notes are too long.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('path-booking'), hashtext(v_booking.mandal_id::text));

  IF v_action = 'REJECT' THEN
    IF v_booking.status <> 'PENDING' THEN RAISE EXCEPTION 'Only pending requests can be rejected.'; END IF;
    UPDATE public.path_bookings
    SET status = 'REJECTED', reviewed_by = v_actor, reviewed_at = now(),
        admin_notes = NULLIF(btrim(COALESCE(p_admin_notes, '')), ''), updated_at = now()
    WHERE id = p_booking_id;

  ELSIF v_action = 'CANCEL' THEN
    IF v_booking.status NOT IN ('PENDING', 'APPROVED', 'RESCHEDULED') THEN
      RAISE EXCEPTION 'This booking cannot be cancelled.';
    END IF;
    UPDATE public.path_bookings
    SET status = 'CANCELLED', reviewed_by = v_actor, reviewed_at = now(),
        admin_notes = NULLIF(btrim(COALESCE(p_admin_notes, '')), ''), updated_at = now()
    WHERE id = p_booking_id;

  ELSIF v_action IN ('APPROVE', 'RESCHEDULE') THEN
    IF v_action = 'APPROVE' AND v_booking.status <> 'PENDING' THEN
      RAISE EXCEPTION 'Only pending requests can be approved.';
    END IF;
    IF v_action = 'RESCHEDULE' AND v_booking.status NOT IN ('PENDING', 'APPROVED', 'RESCHEDULED') THEN
      RAISE EXCEPTION 'This booking cannot be rescheduled.';
    END IF;

    SELECT * INTO v_slot
    FROM public.path_booking_slots
    WHERE id = COALESCE(p_new_slot_id, v_booking.slot_id)
      AND mandal_id = v_booking.mandal_id
      AND is_active = true
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Selected slot is unavailable.'; END IF;
    IF ((v_slot.service_date + v_slot.end_time) AT TIME ZONE 'Asia/Kolkata') <= now() THEN RAISE EXCEPTION 'Past booking times cannot be approved.'; END IF;

    SELECT COALESCE(travel_buffer_minutes, 0) INTO v_buffer
    FROM public.path_booking_settings WHERE mandal_id = v_booking.mandal_id;
    v_buffer := COALESCE(v_buffer, 0);
    v_start := (v_slot.service_date + v_slot.start_time) AT TIME ZONE 'Asia/Kolkata';
    v_end := (v_slot.service_date + v_slot.end_time) AT TIME ZONE 'Asia/Kolkata';

    SELECT EXISTS (
      SELECT 1
      FROM public.path_bookings b
      JOIN public.path_booking_slots s ON s.id = b.slot_id AND s.mandal_id = b.mandal_id
      WHERE b.mandal_id = v_booking.mandal_id
        AND b.id <> v_booking.id
        AND b.status IN ('APPROVED', 'RESCHEDULED')
        AND tstzrange(
          ((s.service_date + s.start_time) AT TIME ZONE 'Asia/Kolkata') - make_interval(mins => v_buffer),
          ((s.service_date + s.end_time) AT TIME ZONE 'Asia/Kolkata') + make_interval(mins => v_buffer),
          '[)'
        ) && tstzrange(
          v_start - make_interval(mins => v_buffer),
          v_end + make_interval(mins => v_buffer),
          '[)'
        )
    ) INTO v_conflict;

    IF v_conflict THEN
      RAISE EXCEPTION 'This time overlaps another confirmed Path Booking. Choose another available slot.';
    END IF;

    UPDATE public.path_bookings
    SET slot_id = v_slot.id,
        status = CASE WHEN v_action = 'APPROVE' THEN 'APPROVED' ELSE 'RESCHEDULED' END,
        reviewed_by = v_actor, reviewed_at = now(),
        admin_notes = NULLIF(btrim(COALESCE(p_admin_notes, '')), ''), updated_at = now()
    WHERE id = p_booking_id;
  ELSE
    RAISE EXCEPTION 'Unsupported Path Booking action.';
  END IF;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, action, details
  ) VALUES (
    v_booking.mandal_id, v_actor, 'PATH_BOOKING_' || v_action,
    jsonb_build_object('booking_id', p_booking_id, 'previous_status', v_booking.status,
      'new_slot_id', COALESCE(p_new_slot_id, v_booking.slot_id), 'notes_present', p_admin_notes IS NOT NULL)
  );

  RETURN p_booking_id;
END;
$$;


REVOKE ALL ON FUNCTION public.create_path_booking(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_path_booking(uuid, text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.review_path_booking(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_path_booking(uuid, text, uuid, text) TO authenticated;

COMMIT;
