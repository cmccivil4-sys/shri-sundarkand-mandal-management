-- Enforce Path Booking slot type and schedule rules inside the review RPC.
BEGIN;

-- NOT VALID allows legacy rows to be inspected/reconciled before a full validation,
-- while PostgreSQL enforces this rule for every newly inserted or updated row.
ALTER TABLE public.path_booking_slots
  DROP CONSTRAINT IF EXISTS path_booking_slots_booking_type_schedule_check;
ALTER TABLE public.path_booking_slots
  ADD CONSTRAINT path_booking_slots_booking_type_schedule_check
  CHECK (
    (booking_type = 'TEMPLE'
      AND EXTRACT(ISODOW FROM service_date) = 6
      AND start_time = TIME '18:00'
      AND end_time = TIME '21:30')
    OR
    (booking_type IN ('HOME', 'OTHER')
      AND EXTRACT(ISODOW FROM service_date) <> 6
      AND end_time > start_time)
  ) NOT VALID;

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
AS $function$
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

  SELECT * INTO v_booking
  FROM public.path_bookings
  WHERE id = p_booking_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Path Booking request not found.'; END IF;
  IF NOT public.is_current_user_account_manager(v_booking.mandal_id) THEN
    RAISE EXCEPTION 'Only Admin or Co-Admin can manage Path Bookings.';
  END IF;
  IF p_admin_notes IS NOT NULL AND length(p_admin_notes) > 2000 THEN
    RAISE EXCEPTION 'Admin notes are too long.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('path-booking'), hashtext(v_booking.mandal_id::text));

  IF v_action = 'REJECT' THEN
    IF v_booking.status <> 'PENDING' THEN
      RAISE EXCEPTION 'Only pending requests can be rejected.';
    END IF;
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

    -- The request's original slot is the persisted source of its requested booking type.
    SELECT * INTO v_old_slot
    FROM public.path_booking_slots
    WHERE id = v_booking.slot_id
      AND mandal_id = v_booking.mandal_id
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Original booking slot is missing or belongs to another Mandal.';
    END IF;
    IF v_old_slot.booking_type NOT IN ('TEMPLE', 'HOME', 'OTHER') THEN
      RAISE EXCEPTION 'Original booking type is invalid.';
    END IF;

    SELECT * INTO v_slot
    FROM public.path_booking_slots
    WHERE id = COALESCE(p_new_slot_id, v_booking.slot_id)
      AND mandal_id = v_booking.mandal_id
      AND is_active = true
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Selected slot is unavailable.'; END IF;

    IF v_slot.booking_type IS DISTINCT FROM v_old_slot.booking_type THEN
      RAISE EXCEPTION 'Selected slot type must match the original booking type.';
    END IF;

    IF v_slot.booking_type = 'TEMPLE' THEN
      IF EXTRACT(ISODOW FROM v_slot.service_date) <> 6
        OR v_slot.start_time <> TIME '18:00'
        OR v_slot.end_time <> TIME '21:30' THEN
        RAISE EXCEPTION 'Saturday temple Path Booking must be 18:00–21:30.';
      END IF;
    ELSIF v_slot.booking_type IN ('HOME', 'OTHER') THEN
      IF EXTRACT(ISODOW FROM v_slot.service_date) = 6 THEN
        RAISE EXCEPTION 'HOME/OTHER Path Booking is not permitted on Saturday.';
      END IF;
      IF v_slot.end_time <= v_slot.start_time THEN
        RAISE EXCEPTION 'End time must be later than start time.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Selected slot has an invalid booking type.';
    END IF;

    IF ((v_slot.service_date + v_slot.end_time) AT TIME ZONE 'Asia/Kolkata') <= now() THEN
      RAISE EXCEPTION 'Past booking times cannot be approved.';
    END IF;

    SELECT COALESCE(travel_buffer_minutes, 0) INTO v_buffer
    FROM public.path_booking_settings
    WHERE mandal_id = v_booking.mandal_id;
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
      'new_slot_id', COALESCE(p_new_slot_id, v_booking.slot_id),
      'original_booking_type', CASE WHEN v_action IN ('APPROVE', 'RESCHEDULE') THEN v_old_slot.booking_type ELSE NULL END,
      'selected_booking_type', CASE WHEN v_action IN ('APPROVE', 'RESCHEDULE') THEN v_slot.booking_type ELSE NULL END,
      'notes_present', p_admin_notes IS NOT NULL)
  );

  RETURN p_booking_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.review_path_booking(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_path_booking(uuid, text, uuid, text) TO authenticated;

DO $guard$
BEGIN
  IF has_function_privilege('anon', 'public.review_path_booking(uuid,text,uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous execution of review_path_booking must remain revoked.';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.review_path_booking(uuid,text,uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated review RPC execution is required.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.path_booking_slots'::regclass
      AND conname = 'path_booking_slots_booking_type_schedule_check'
  ) THEN
    RAISE EXCEPTION 'Path Booking slot schedule constraint was not installed.';
  END IF;
END;
$guard$;

COMMIT;
