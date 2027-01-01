-- Close direct PostgREST writes to Path Booking slots.
-- All manager slot creation/deactivation now passes through validated, audited RPCs.
BEGIN;

CREATE OR REPLACE FUNCTION public.create_path_booking_slot(
  p_service_date date,
  p_start_time time,
  p_end_time time,
  p_booking_type text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_mandal_id uuid;
  v_slot_id uuid;
  v_buffer integer := 0;
  v_start timestamptz;
  v_end timestamptz;
  v_conflict boolean;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;

  SELECT mm.mandal_id INTO v_mandal_id
  FROM public.mandal_members mm
  WHERE mm.user_id = v_actor AND mm.is_active = true
    AND mm.role IN ('admin', 'sub_admin')
  ORDER BY CASE mm.role WHEN 'admin' THEN 1 ELSE 2 END
  LIMIT 1;

  IF v_mandal_id IS NULL OR NOT public.is_current_user_account_manager(v_mandal_id) THEN
    RAISE EXCEPTION 'Only an active Admin or Co-Admin can create slots.';
  END IF;
  IF p_service_date IS NULL OR p_service_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'A future service date is required.';
  END IF;
  IF p_start_time IS NULL OR p_end_time IS NULL OR p_end_time <= p_start_time THEN
    RAISE EXCEPTION 'End time must be later than start time.';
  END IF;
  IF p_booking_type = 'TEMPLE' THEN
    IF EXTRACT(ISODOW FROM p_service_date) <> 6
      OR p_start_time <> TIME '18:00' OR p_end_time <> TIME '21:30' THEN
      RAISE EXCEPTION 'Saturday temple slots must be 18:00–21:30.';
    END IF;
  ELSIF p_booking_type IN ('HOME', 'OTHER') THEN
    IF EXTRACT(ISODOW FROM p_service_date) = 6 THEN
      RAISE EXCEPTION 'Saturday is reserved for temple Path Booking.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid Path Booking type.';
  END IF;

  IF ((p_service_date + p_end_time) AT TIME ZONE 'Asia/Kolkata') <= now() THEN
    RAISE EXCEPTION 'Past booking times cannot be created.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('path-booking'), hashtext(v_mandal_id::text));
  SELECT COALESCE(s.travel_buffer_minutes, 0) INTO v_buffer
  FROM public.path_booking_settings s WHERE s.mandal_id = v_mandal_id;
  v_buffer := COALESCE(v_buffer, 0);
  v_start := (p_service_date + p_start_time) AT TIME ZONE 'Asia/Kolkata';
  v_end := (p_service_date + p_end_time) AT TIME ZONE 'Asia/Kolkata';

  SELECT EXISTS (
    SELECT 1
    FROM public.path_bookings b
    JOIN public.path_booking_slots s ON s.id = b.slot_id AND s.mandal_id = b.mandal_id
    WHERE b.mandal_id = v_mandal_id
      AND b.status IN ('APPROVED', 'RESCHEDULED')
      AND tstzrange(
        ((s.service_date + s.start_time) AT TIME ZONE 'Asia/Kolkata') - make_interval(mins => v_buffer),
        ((s.service_date + s.end_time) AT TIME ZONE 'Asia/Kolkata') + make_interval(mins => v_buffer), '[)'
      ) && tstzrange(
        v_start - make_interval(mins => v_buffer),
        v_end + make_interval(mins => v_buffer), '[)'
      )
  ) INTO v_conflict;
  IF v_conflict THEN RAISE EXCEPTION 'This slot conflicts with a confirmed Path Booking.'; END IF;

  INSERT INTO public.path_booking_slots (
    mandal_id, service_date, booking_type, start_time, end_time, created_by, is_active
  ) VALUES (
    v_mandal_id, p_service_date, p_booking_type, p_start_time, p_end_time, v_actor, true
  )
  ON CONFLICT (mandal_id, service_date, start_time, end_time)
  DO UPDATE SET is_active = true
  RETURNING id INTO v_slot_id;

  INSERT INTO public.admin_audit_log (mandal_id, actor_user_id, action, details)
  VALUES (v_mandal_id, v_actor, 'PATH_BOOKING_SLOT_CREATED',
    jsonb_build_object('slot_id', v_slot_id, 'service_date', p_service_date,
      'start_time', p_start_time, 'end_time', p_end_time, 'booking_type', p_booking_type));

  RETURN v_slot_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.deactivate_path_booking_slot(p_slot_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_slot public.path_booking_slots%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  SELECT * INTO v_slot
  FROM public.path_booking_slots
  WHERE id = p_slot_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Path Booking slot not found.'; END IF;
  IF NOT public.is_current_user_account_manager(v_slot.mandal_id) THEN
    RAISE EXCEPTION 'Only an active Admin or Co-Admin can remove slots.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('path-booking'), hashtext(v_slot.mandal_id::text));
  IF EXISTS (
    SELECT 1 FROM public.path_bookings b
    WHERE b.mandal_id = v_slot.mandal_id
      AND b.slot_id = v_slot.id
      AND b.status IN ('PENDING', 'APPROVED', 'RESCHEDULED')
  ) THEN
    RAISE EXCEPTION 'A slot with a pending or confirmed booking cannot be removed. Resolve the booking first.';
  END IF;

  UPDATE public.path_booking_slots SET is_active = false
  WHERE id = v_slot.id AND mandal_id = v_slot.mandal_id;

  INSERT INTO public.admin_audit_log (mandal_id, actor_user_id, action, details)
  VALUES (v_slot.mandal_id, v_actor, 'PATH_BOOKING_SLOT_DEACTIVATED',
    jsonb_build_object('slot_id', v_slot.id, 'service_date', v_slot.service_date,
      'start_time', v_slot.start_time, 'end_time', v_slot.end_time, 'booking_type', v_slot.booking_type));
END;
$function$;

-- Keep read access only for authenticated clients. SECURITY DEFINER booking RPCs
-- continue to create their private backing slots without exposing table writes.
REVOKE INSERT, UPDATE, DELETE ON public.path_booking_slots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.path_booking_slots TO authenticated;

REVOKE ALL ON FUNCTION public.create_path_booking_slot(date, time, time, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_path_booking_slot(date, time, time, text) TO authenticated;
REVOKE ALL ON FUNCTION public.deactivate_path_booking_slot(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deactivate_path_booking_slot(uuid) TO authenticated;

DO $guard$
BEGIN
  IF has_table_privilege('authenticated', 'public.path_booking_slots', 'INSERT')
     OR has_table_privilege('authenticated', 'public.path_booking_slots', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.path_booking_slots', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated direct writes to path_booking_slots must remain revoked.';
  END IF;
  IF has_function_privilege('anon', 'public.create_path_booking_slot(date,time,time,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.deactivate_path_booking_slot(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous execution of slot-management RPCs must remain revoked.';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.create_path_booking_slot(date,time,time,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.deactivate_path_booking_slot(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated execution of secure slot-management RPCs is required.';
  END IF;
END;
$guard$;

COMMIT;
