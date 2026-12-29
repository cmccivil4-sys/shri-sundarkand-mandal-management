-- Persist the participant count entered in the direct-time Path Booking form.
-- Keep the existing 8-argument RPC for older clients; the 9-argument overload
-- records the participant count atomically for updated clients.
BEGIN;

ALTER TABLE public.path_bookings
  ADD COLUMN IF NOT EXISTS participants_count integer NOT NULL DEFAULT 1
  CHECK (participants_count BETWEEN 1 AND 2000);

COMMENT ON COLUMN public.path_bookings.participants_count IS
  'Total number of participants entered by the Path Booking applicant.';

CREATE OR REPLACE FUNCTION public.create_path_booking_request(
  p_service_date date,
  p_start_time time,
  p_end_time time,
  p_booking_type text,
  p_family_name text,
  p_mobile text,
  p_address text,
  p_special_instructions text,
  p_participants_count integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_booking_id uuid;
  v_updated_rows integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_participants_count IS NULL OR p_participants_count NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'सहभागींची संख्या १ ते २००० दरम्यान असावी.';
  END IF;

  -- Delegate all existing date, time, venue, Mandal-access and applicant
  -- validation to the already-deployed 8-argument direct-time RPC.
  v_booking_id := public.create_path_booking_request(
    p_service_date,
    p_start_time,
    p_end_time,
    p_booking_type,
    p_family_name,
    p_mobile,
    p_address,
    p_special_instructions
  );

  UPDATE public.path_bookings
  SET participants_count = p_participants_count
  WHERE id = v_booking_id
    AND booked_by = v_user_id;

  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> 1 THEN
    RAISE EXCEPTION 'Path Booking participant count could not be saved.';
  END IF;

  RETURN v_booking_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_path_booking_request(
  date, time, time, text, text, text, text, text, integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_path_booking_request(
  date, time, time, text, text, text, text, text, integer
) TO authenticated;

COMMIT;
