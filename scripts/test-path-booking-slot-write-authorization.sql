-- Isolated SQL contract test for Path Booking slot write authorization.
\set ON_ERROR_STOP on

CREATE TABLE public.mandals (id uuid PRIMARY KEY);
CREATE TABLE public.mandal_members (
  mandal_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL,
  is_active boolean NOT NULL
);
CREATE TABLE public.path_booking_settings (
  mandal_id uuid PRIMARY KEY,
  travel_buffer_minutes integer NOT NULL DEFAULT 0
);
CREATE TABLE public.path_booking_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL,
  service_date date NOT NULL,
  booking_type text NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  created_by uuid,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT path_booking_slots_unique UNIQUE (mandal_id, service_date, start_time, end_time)
);
CREATE TABLE public.path_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL,
  slot_id uuid NOT NULL,
  status text NOT NULL
);
CREATE TABLE public.admin_audit_log (
  mandal_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  action text NOT NULL,
  details jsonb NOT NULL
);

CREATE OR REPLACE FUNCTION public.is_current_user_account_manager(p_mandal_id uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('test.is_manager', true), 'false') = 'true'
$$;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.path_booking_slots TO authenticated;
CREATE OR REPLACE FUNCTION public.test_assert(condition boolean, message text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF NOT condition THEN RAISE EXCEPTION '%', message; END IF; END $$;

INSERT INTO public.mandals VALUES ('22222222-2222-4222-8222-222222222222');
INSERT INTO public.mandal_members VALUES (
  '22222222-2222-4222-8222-222222222222',
  '11111111-1111-4111-8111-111111111111', 'admin', true
);
INSERT INTO public.path_booking_settings VALUES ('22222222-2222-4222-8222-222222222222', 0);

CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

-- Migration is applied after the fixture schema exists.
\ir ../supabase/migrations/20270101110000_path_booking_slot_write_authorization.sql

SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SELECT set_config('test.is_manager', 'true', false);

DO $$
DECLARE
  v_slot uuid;
BEGIN
  IF has_table_privilege('authenticated', 'public.path_booking_slots', 'INSERT')
     OR has_table_privilege('authenticated', 'public.path_booking_slots', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.path_booking_slots', 'DELETE') THEN
    RAISE EXCEPTION 'Direct authenticated slot writes remain available.';
  END IF;

  IF has_function_privilege('anon', 'public.create_path_booking_slot(date,time,time,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.deactivate_path_booking_slot(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon unexpectedly has slot-management RPC access.';
  END IF;

  v_slot := public.create_path_booking_slot(
    DATE '2027-01-02', TIME '18:00', TIME '21:30', 'TEMPLE'
  );
  IF v_slot IS NULL THEN RAISE EXCEPTION 'Valid Saturday slot was not created.'; END IF;

  BEGIN
    PERFORM public.create_path_booking_slot(
      DATE '2027-01-02', TIME '17:00', TIME '20:00', 'TEMPLE'
    );
    RAISE EXCEPTION 'Invalid Saturday hours were accepted.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Invalid Saturday hours were accepted.' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.create_path_booking_slot(
      DATE '2027-01-03', TIME '10:00', TIME '11:00', 'TEMPLE'
    );
    RAISE EXCEPTION 'Temple slot on a non-Saturday was accepted.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Temple slot on a non-Saturday was accepted.' THEN RAISE; END IF;
  END;

  INSERT INTO public.path_bookings (mandal_id, slot_id, status)
  VALUES ('22222222-2222-4222-8222-222222222222', v_slot, 'APPROVED');

  BEGIN
    PERFORM public.deactivate_path_booking_slot(v_slot);
    RAISE EXCEPTION 'A confirmed slot was deactivated.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'A confirmed slot was deactivated.' THEN RAISE; END IF;
  END;
END;
$$;

-- A normal authenticated caller cannot mutate the slot table directly.
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    INSERT INTO public.path_booking_slots (
      mandal_id, service_date, booking_type, start_time, end_time
    ) VALUES (
      '22222222-2222-4222-8222-222222222222',
      DATE '2027-01-09', 'TEMPLE', TIME '18:00', TIME '21:30'
    );
    RAISE EXCEPTION 'Direct slot INSERT unexpectedly succeeded.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;

SELECT public.test_assert(
  (SELECT count(*) = 1 FROM public.admin_audit_log WHERE action = 'PATH_BOOKING_SLOT_CREATED'),
  'Slot creation audit event is missing.'
);
