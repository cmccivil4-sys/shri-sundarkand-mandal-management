DO $$
DECLARE
  v_user_id uuid := '11111111-1111-4111-8111-111111111111';
  v_booking_id uuid;
  v_count integer;
  v_before integer;
  v_rpc regprocedure := to_regprocedure(
    'public.create_path_booking_request(date,time,time,text,text,text,text,text,integer)'
  );
BEGIN
  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, false);

  v_booking_id := public.create_path_booking_request(
    DATE '2027-01-02', TIME '18:00', TIME '21:30', 'TEMPLE',
    'Test Family', '9876543210', 'Mandal Temple, Urjanagar', NULL, 25
  );
  SELECT participants_count INTO v_count
  FROM public.path_bookings WHERE id = v_booking_id;
  IF v_count <> 25 THEN
    RAISE EXCEPTION 'Expected 25 participants, got %', v_count;
  END IF;

  SELECT count(*) INTO v_before FROM public.path_bookings;
  BEGIN
    PERFORM public.create_path_booking_request(
      DATE '2027-01-02', TIME '18:00', TIME '21:30', 'TEMPLE',
      'Invalid Family', '9876543210', 'Mandal Temple, Urjanagar', NULL, 0
    );
    RAISE EXCEPTION 'EXPECTED_INVALID_COUNT_REJECTION';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'EXPECTED_INVALID_COUNT_REJECTION' THEN
      RAISE;
    END IF;
  END;
  IF (SELECT count(*) FROM public.path_bookings) <> v_before THEN
    RAISE EXCEPTION 'Invalid participant count created a booking row';
  END IF;

  -- The original 8-argument contract remains callable for older app versions.
  v_booking_id := public.create_path_booking_request(
    DATE '2027-01-02', TIME '18:00', TIME '21:30', 'TEMPLE',
    'Legacy Family', '9876543210', 'Mandal Temple, Urjanagar', NULL
  );
  SELECT participants_count INTO v_count
  FROM public.path_bookings WHERE id = v_booking_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Legacy 8-argument call should default to 1 participant, got %', v_count;
  END IF;

  IF v_rpc IS NULL THEN
    RAISE EXCEPTION 'Missing 9-argument participant-count RPC';
  END IF;
  IF has_function_privilege('anon', v_rpc, 'EXECUTE') THEN
    RAISE EXCEPTION 'anon unexpectedly has EXECUTE on participant-count RPC';
  END IF;
  IF NOT has_function_privilege('authenticated', v_rpc, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated is missing EXECUTE on participant-count RPC';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_rpc) THEN
    RAISE EXCEPTION 'Participant-count RPC must remain SECURITY DEFINER';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = v_rpc AND p.proconfig @> ARRAY['search_path=""']
  ) THEN
    RAISE EXCEPTION 'Participant-count RPC must use an empty search_path';
  END IF;
END;
$$;
