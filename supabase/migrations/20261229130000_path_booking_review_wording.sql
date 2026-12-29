-- Clarify that time conflicts are resolved by Admin/Co-Admin review, not by browsing available slots.
CREATE OR REPLACE FUNCTION public.review_path_booking(
  p_booking_id uuid,
  p_action text,
  p_new_slot_id uuid DEFAULT NULL::uuid,
  p_admin_notes text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.path_bookings%ROWTYPE;
  v_slot public.path_booking_slots%ROWTYPE;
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
    IF NOT FOUND THEN RAISE EXCEPTION 'Selected booking time could not be found.'; END IF;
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
      RAISE EXCEPTION 'This time overlaps another confirmed Path Booking. Admin / Co-Admin must review and choose a different time before approval.';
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
$function$;
