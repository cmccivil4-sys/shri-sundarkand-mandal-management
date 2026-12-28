-- Isolated authorization regression test for the Admin PIN SECURITY DEFINER RPCs.
-- Runs only inside the disposable CI database created by test-migrations.sh.
BEGIN;

-- Fixture identities: main Admin, Co-Admin, regular Member, and non-member User.
INSERT INTO auth.users (id, email) VALUES
  ('10000000-0000-4000-8000-000000000001', 'pin-admin@example.test'),
  ('10000000-0000-4000-8000-000000000002', 'pin-coadmin@example.test'),
  ('10000000-0000-4000-8000-000000000003', 'pin-member@example.test'),
  ('10000000-0000-4000-8000-000000000004', 'pin-user@example.test');

INSERT INTO public.mandals (id, name)
VALUES ('20000000-0000-4000-8000-000000000001', 'Security RPC Test Mandal');

-- The historical base schema allowed only admin/member. Expand the disposable
-- test fixture constraint to represent the current sub_admin role used by V2.
DO $fixture$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.mandal_members'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.mandal_members DROP CONSTRAINT %I', v_constraint.conname);
  END LOOP;
END;
$fixture$;
ALTER TABLE public.mandal_members
  ADD CONSTRAINT test_mandal_members_role_check
  CHECK (role IN ('admin', 'sub_admin', 'member'));

INSERT INTO public.mandal_members (mandal_id, user_id, role, is_active) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'admin', true),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'sub_admin', true),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'member', true);

SET ROLE authenticated;

-- Main Admin: can inspect, set, verify, and change their own PIN.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
DO $test$
BEGIN
  IF public.get_admin_security_pin_status('20000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'New Admin unexpectedly already has a PIN.';
  END IF;
  IF NOT public.set_admin_security_pin('20000000-0000-4000-8000-000000000001', '123456', NULL) THEN
    RAISE EXCEPTION 'Main Admin could not set initial PIN.';
  END IF;
  IF NOT public.verify_admin_security_pin('20000000-0000-4000-8000-000000000001', '123456') THEN
    RAISE EXCEPTION 'Main Admin could not verify correct PIN.';
  END IF;
  IF public.verify_admin_security_pin('20000000-0000-4000-8000-000000000001', '654321') THEN
    RAISE EXCEPTION 'Incorrect PIN was accepted for Main Admin.';
  END IF;
  IF NOT public.set_admin_security_pin('20000000-0000-4000-8000-000000000001', '234567', '123456') THEN
    RAISE EXCEPTION 'Main Admin could not change PIN using current PIN.';
  END IF;
  IF NOT public.verify_admin_security_pin('20000000-0000-4000-8000-000000000001', '234567') THEN
    RAISE EXCEPTION 'Changed PIN did not verify for Main Admin.';
  END IF;
END;
$test$;

-- Co-Admin: V2's is_current_admin helper includes sub_admin and should permit PIN use.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
DO $test$
BEGIN
  IF NOT public.set_admin_security_pin('20000000-0000-4000-8000-000000000001', '345678', NULL) THEN
    RAISE EXCEPTION 'Co-Admin could not set initial PIN.';
  END IF;
  IF NOT public.verify_admin_security_pin('20000000-0000-4000-8000-000000000001', '345678') THEN
    RAISE EXCEPTION 'Co-Admin could not verify correct PIN.';
  END IF;
END;
$test$;

-- Member: must be denied by the RPC's administrator guard.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
DO $test$
BEGIN
  BEGIN
    PERFORM public.get_admin_security_pin_status('20000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'TEST_FAILURE: Member unexpectedly accessed Admin PIN status.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'TEST_FAILURE: Member unexpectedly accessed Admin PIN status.' THEN
      RAISE;
    END IF;
    IF SQLERRM <> 'Access denied: active Mandal administrator required.' THEN
      RAISE EXCEPTION 'Member was rejected for an unexpected reason: %', SQLERRM;
    END IF;
  END;
END;
$test$;

-- Authenticated User without Mandal membership: must also be denied.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
DO $test$
BEGIN
  BEGIN
    PERFORM public.set_admin_security_pin('20000000-0000-4000-8000-000000000001', '456789', NULL);
    RAISE EXCEPTION 'TEST_FAILURE: Non-member User unexpectedly set an Admin PIN.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'TEST_FAILURE: Non-member User unexpectedly set an Admin PIN.' THEN
      RAISE;
    END IF;
    IF SQLERRM <> 'Access denied: active Mandal administrator required.' THEN
      RAISE EXCEPTION 'Non-member User was rejected for an unexpected reason: %', SQLERRM;
    END IF;
  END;
END;
$test$;

RESET ROLE;

-- The four private tables must remain inaccessible directly to both API roles.
DO $test$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'admin_security_pin_events',
    'admin_security_pins',
    'bhajan_library_upload_sessions',
    'birthday_notification_sms_webhook_tokens'
  ] LOOP
    IF has_table_privilege('anon', format('public.%I', v_table), 'SELECT')
       OR has_table_privilege('anon', format('public.%I', v_table), 'INSERT')
       OR has_table_privilege('anon', format('public.%I', v_table), 'UPDATE')
       OR has_table_privilege('anon', format('public.%I', v_table), 'DELETE')
       OR has_table_privilege('authenticated', format('public.%I', v_table), 'SELECT')
       OR has_table_privilege('authenticated', format('public.%I', v_table), 'INSERT')
       OR has_table_privilege('authenticated', format('public.%I', v_table), 'UPDATE')
       OR has_table_privilege('authenticated', format('public.%I', v_table), 'DELETE') THEN
      RAISE EXCEPTION 'Direct API-role privilege remains on private table %', v_table;
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = format('public.%I', v_table)::regclass) THEN
      RAISE EXCEPTION 'RLS is not enabled on private table %', v_table;
    END IF;
  END LOOP;
END;
$test$;

-- Service-role workers retain the minimum table privileges needed for uploads and SMS delivery.
DO $service_role$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'bhajan_library_upload_sessions',
    'birthday_notification_sms_webhook_tokens',
    'birthday_notification_sms_events'
  ] LOOP
    IF NOT has_table_privilege('service_role', format('public.%I', v_table), 'SELECT')
       OR NOT has_table_privilege('service_role', format('public.%I', v_table), 'INSERT')
       OR NOT has_table_privilege('service_role', format('public.%I', v_table), 'UPDATE')
       OR NOT has_table_privilege('service_role', format('public.%I', v_table), 'DELETE') THEN
      RAISE EXCEPTION 'service_role is missing required worker CRUD access on %', v_table;
    END IF;
  END LOOP;

  FOREACH v_table IN ARRAY ARRAY[
    'birthday_notification_settings',
    'mandal_directory_members',
    'mandal_members',
    'mandals'
  ] LOOP
    IF NOT has_table_privilege('service_role', format('public.%I', v_table), 'SELECT') THEN
      RAISE EXCEPTION 'service_role is missing required birthday worker read access on %', v_table;
    END IF;
  END LOOP;

  IF NOT has_table_privilege('authenticated', 'public.birthday_notification_sms_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.birthday_notification_sms_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.birthday_notification_sms_events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.birthday_notification_sms_events', 'DELETE') THEN
    RAISE EXCEPTION 'SMS event history must be read-only for authenticated users.';
  END IF;
END;
$service_role$;

ROLLBACK;
