-- Main-branch reconciliation: preserve the legacy booking table before installing the V2 contract.
-- The old Production table was empty when archived; this migration preserves any legacy rows
-- in the archive and never silently drops them.
DO $$
BEGIN
  IF to_regclass('public.path_bookings') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema='public' AND table_name='path_bookings' AND column_name='applicant_name'
     ) THEN
    IF to_regclass('public.path_bookings_legacy') IS NOT NULL THEN
      RAISE EXCEPTION 'Both legacy path_bookings and path_bookings_legacy exist; manual reconciliation required.';
    END IF;
    ALTER TABLE public.path_bookings RENAME TO path_bookings_legacy;
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.path_bookings_legacy') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.path_bookings_legacy FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT SELECT ON public.path_bookings_legacy TO service_role';
  END IF;
END $$;

-- Version 2.0 Part 1A: approved read access for Programs and secure Path Booking.
-- Staging-first migration. Does not grant Member/User access to financial data or directory records.

CREATE OR REPLACE FUNCTION public.is_current_user_program_reader(p_mandal_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_mandal_id IS NULL THEN false
    ELSE (
      EXISTS (
        SELECT 1
        FROM public.mandal_members mm
        WHERE mm.mandal_id = p_mandal_id
          AND mm.user_id = auth.uid()
          AND mm.is_active = true
          AND mm.role IN ('admin', 'sub_admin', 'member')
      )
      OR (
        NOT EXISTS (
          SELECT 1 FROM public.mandal_members mm
          WHERE mm.mandal_id = p_mandal_id AND mm.user_id = auth.uid()
        )
        AND EXISTS (
          SELECT 1
          FROM public.registration_approval_requests rar
          WHERE rar.mandal_id = p_mandal_id
            AND rar.user_id = auth.uid()
            AND (
              rar.status = 'APPROVED'
              OR (
                rar.status = 'WITHDRAWN'
                AND rar.rejection_reason = 'Account designation changed to user'
              )
            )
        )
      )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_current_user_program_reader(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_program_reader(uuid) TO authenticated;

DROP POLICY IF EXISTS programs_select ON public.programs;
CREATE POLICY programs_select
ON public.programs
FOR SELECT
TO authenticated
USING (public.is_current_user_program_reader(mandal_id));

CREATE TABLE IF NOT EXISTS public.path_booking_settings (
  mandal_id uuid PRIMARY KEY REFERENCES public.mandals(id) ON DELETE CASCADE,
  admin_contact_phone text,
  travel_buffer_minutes integer NOT NULL DEFAULT 0
    CHECK (travel_buffer_minutes >= 0 AND travel_buffer_minutes <= 240),
  booking_instructions text,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.path_booking_settings (mandal_id)
SELECT id FROM public.mandals
ON CONFLICT (mandal_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.path_booking_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  service_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT path_booking_slots_saturday CHECK (EXTRACT(ISODOW FROM service_date) = 6),
  CONSTRAINT path_booking_slots_valid_time CHECK (end_time > start_time),
  CONSTRAINT path_booking_slots_unique UNIQUE (mandal_id, service_date, start_time, end_time),
  CONSTRAINT path_booking_slots_mandal_id_id_unique UNIQUE (mandal_id, id)
);

CREATE INDEX IF NOT EXISTS path_booking_slots_available_idx
ON public.path_booking_slots (mandal_id, service_date, start_time)
WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.path_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  slot_id uuid NOT NULL REFERENCES public.path_booking_slots(id) ON DELETE RESTRICT,
  booked_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  family_name text NOT NULL CHECK (length(btrim(family_name)) BETWEEN 2 AND 160),
  mobile text NOT NULL CHECK (length(regexp_replace(mobile, '[^0-9]', '', 'g')) BETWEEN 10 AND 15),
  address text NOT NULL CHECK (length(btrim(address)) BETWEEN 5 AND 1000),
  special_instructions text CHECK (special_instructions IS NULL OR length(special_instructions) <= 2000),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'CANCELLED')),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  admin_notes text CHECK (admin_notes IS NULL OR length(admin_notes) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT path_bookings_slot_mandal_fk
    FOREIGN KEY (mandal_id, slot_id)
    REFERENCES public.path_booking_slots (mandal_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS path_bookings_mandal_status_idx
ON public.path_bookings (mandal_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS path_bookings_booked_by_idx
ON public.path_bookings (booked_by, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS path_bookings_one_pending_per_user_slot
ON public.path_bookings (slot_id, booked_by)
WHERE status = 'PENDING';

ALTER TABLE public.path_booking_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.path_booking_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.path_bookings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.path_booking_settings, public.path_booking_slots, public.path_bookings FROM anon, authenticated;
GRANT SELECT ON public.path_booking_settings, public.path_booking_slots, public.path_bookings TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.path_booking_slots TO authenticated;
GRANT INSERT, UPDATE ON public.path_booking_settings TO authenticated;

DROP POLICY IF EXISTS path_booking_settings_read ON public.path_booking_settings;
CREATE POLICY path_booking_settings_read
ON public.path_booking_settings FOR SELECT TO authenticated
USING (public.is_current_user_program_reader(mandal_id));

DROP POLICY IF EXISTS path_booking_settings_manage ON public.path_booking_settings;
CREATE POLICY path_booking_settings_manage
ON public.path_booking_settings FOR ALL TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS path_booking_slots_read ON public.path_booking_slots;
CREATE POLICY path_booking_slots_read
ON public.path_booking_slots FOR SELECT TO authenticated
USING (public.is_current_user_program_reader(mandal_id));

DROP POLICY IF EXISTS path_booking_slots_manage_insert ON public.path_booking_slots;
CREATE POLICY path_booking_slots_manage_insert
ON public.path_booking_slots FOR INSERT TO authenticated
WITH CHECK (
  public.is_current_user_account_manager(mandal_id)
  AND created_by = (SELECT auth.uid())
);

DROP POLICY IF EXISTS path_booking_slots_manage_update ON public.path_booking_slots;
CREATE POLICY path_booking_slots_manage_update
ON public.path_booking_slots FOR UPDATE TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS path_booking_slots_manage_delete ON public.path_booking_slots;
CREATE POLICY path_booking_slots_manage_delete
ON public.path_booking_slots FOR DELETE TO authenticated
USING (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS path_bookings_read_own_or_manager ON public.path_bookings;
CREATE POLICY path_bookings_read_own_or_manager
ON public.path_bookings FOR SELECT TO authenticated
USING (
  (booked_by = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id))
  OR public.is_current_user_account_manager(mandal_id)
);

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
  IF EXTRACT(ISODOW FROM v_slot.service_date) <> 6 THEN
    RAISE EXCEPTION 'Path Booking is available only on Saturdays.';
  END IF;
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
    IF EXTRACT(ISODOW FROM v_slot.service_date) <> 6 THEN
      RAISE EXCEPTION 'Path Booking is available only on Saturdays.';
    END IF;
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
