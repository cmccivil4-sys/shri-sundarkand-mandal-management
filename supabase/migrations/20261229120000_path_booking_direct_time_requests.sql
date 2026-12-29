-- Direct-time Path Booking requests: no Admin-created availability slots are required.
-- A private backing slot is retained internally for compatibility with existing review/audit RPCs.
BEGIN;

CREATE OR REPLACE FUNCTION public.create_path_booking_request(
  p_service_date date,
  p_start_time time,
  p_end_time time,
  p_booking_type text,
  p_family_name text,
  p_mobile text,
  p_address text,
  p_special_instructions text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_mandal_id uuid;
  v_slot_id uuid;
  v_booking_id uuid;
  v_venue_type text;
  v_slot_type text;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;

  SELECT mm.mandal_id INTO v_mandal_id
  FROM public.mandal_members mm
  WHERE mm.user_id = v_user_id AND mm.is_active = true
  ORDER BY CASE mm.role WHEN 'admin' THEN 1 WHEN 'sub_admin' THEN 2 ELSE 3 END
  LIMIT 1;

  IF v_mandal_id IS NULL THEN
    SELECT rar.mandal_id INTO v_mandal_id
    FROM public.registration_approval_requests rar
    WHERE rar.user_id = v_user_id
      AND (rar.status = 'APPROVED'
        OR (rar.status = 'WITHDRAWN' AND rar.rejection_reason = 'Account designation changed to user'))
      AND NOT EXISTS (SELECT 1 FROM public.mandal_members mm WHERE mm.user_id = v_user_id)
    ORDER BY rar.reviewed_at DESC NULLS LAST, rar.requested_at DESC
    LIMIT 1;
  END IF;

  IF v_mandal_id IS NULL OR NOT public.is_current_user_program_reader(v_mandal_id) THEN
    RAISE EXCEPTION 'Approved Mandal access is required to request a Path Booking.';
  END IF;
  IF p_service_date IS NULL OR p_service_date <= CURRENT_DATE THEN
    RAISE EXCEPTION 'आजची किंवा मागील तारीख निवडता येत नाही.';
  END IF;
  IF p_start_time IS NULL OR p_end_time IS NULL OR p_end_time <= p_start_time THEN
    RAISE EXCEPTION 'समाप्ती वेळ सुरुवातीच्या वेळेपेक्षा नंतरची असावी.';
  END IF;
  IF p_booking_type IS NULL OR p_booking_type NOT IN ('TEMPLE', 'HOME', 'OTHER') THEN
    RAISE EXCEPTION 'Invalid Path Booking type.';
  END IF;
  IF p_booking_type = 'TEMPLE' THEN
    IF EXTRACT(ISODOW FROM p_service_date) <> 6
      OR p_start_time <> TIME '18:00'
      OR p_end_time <> TIME '21:30' THEN
      RAISE EXCEPTION 'शनिवार मंदिर पाठाची निश्चित वेळ सायंकाळी ६:०० ते रात्री ९:३० आहे.';
    END IF;
    v_venue_type := 'MANDIR';
    v_slot_type := 'TEMPLE';
  ELSE
    IF EXTRACT(ISODOW FROM p_service_date) = 6 THEN
      RAISE EXCEPTION 'शनिवार मंदिर पाठासाठी राखीव आहे.';
    END IF;
    IF p_booking_type = 'HOME' THEN v_venue_type := 'HOME'; v_slot_type := 'HOME';
    ELSE v_venue_type := 'OTHER_LOCATION'; v_slot_type := 'OTHER'; END IF;
  END IF;

  IF p_family_name IS NULL OR length(btrim(p_family_name)) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'अर्जदार / कुटुंबाचे वैध नाव आवश्यक आहे.';
  END IF;
  IF p_mobile IS NULL OR length(regexp_replace(p_mobile, '[^0-9]', '', 'g')) NOT BETWEEN 10 AND 15 THEN
    RAISE EXCEPTION 'वैध मोबाईल क्रमांक आवश्यक आहे.';
  END IF;
  IF p_address IS NULL OR length(btrim(p_address)) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'संपूर्ण पत्ता आवश्यक आहे.';
  END IF;
  IF p_special_instructions IS NOT NULL AND length(p_special_instructions) > 2000 THEN
    RAISE EXCEPTION 'अतिरिक्त सूचना खूप मोठ्या आहेत.';
  END IF;
  IF ((p_service_date + p_end_time) AT TIME ZONE 'Asia/Kolkata') <= now() THEN
    RAISE EXCEPTION 'भूतकाळातील वेळेसाठी बुकिंग विनंती करता येत नाही.';
  END IF;

  -- The slot row is internal compatibility data only; it is never offered as an available slot.
  INSERT INTO public.path_booking_slots (
    mandal_id, service_date, booking_type, start_time, end_time, created_by, is_active
  ) VALUES (
    v_mandal_id, p_service_date, v_slot_type, p_start_time, p_end_time, v_user_id, true
  )
  ON CONFLICT (mandal_id, service_date, start_time, end_time)
  DO UPDATE SET is_active = true
  RETURNING id INTO v_slot_id;

  INSERT INTO public.path_bookings (
    mandal_id, slot_id, booked_by, family_name, mobile, address, special_instructions, status
  ) VALUES (
    v_mandal_id, v_slot_id, v_user_id, btrim(p_family_name),
    regexp_replace(p_mobile, '[^0-9]', '', 'g'), btrim(p_address),
    NULLIF(btrim(COALESCE(p_special_instructions, '')), ''), 'PENDING'
  )
  RETURNING id INTO v_booking_id;

  RETURN v_booking_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_path_booking_request(date, time, time, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_path_booking_request(date, time, time, text, text, text, text, text) TO authenticated;

COMMIT;
