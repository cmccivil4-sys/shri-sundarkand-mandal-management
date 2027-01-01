SELECT public.test_clear_pin_proofs();
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT set_config('test.is_manager', 'true', false);
SELECT set_config('test.is_admin', 'true', false);
SET ROLE authenticated;

DO $settings_requires_pin$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.upsert_mandal_settings(
      '22222222-2222-4222-8222-222222222222','Test Mandal'
    );
    RAISE EXCEPTION 'Expected settings save without PIN to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$settings_requires_pin$;

SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
DO $settings_consumes_pin$
DECLARE v_row public.mandal_settings;
BEGIN
  v_row := public.upsert_mandal_settings(
    '22222222-2222-4222-8222-222222222222','PIN approved settings'
  );
  IF v_row.mandal_name IS DISTINCT FROM 'PIN approved settings' THEN
    RAISE EXCEPTION 'PIN-authorized settings save did not persist';
  END IF;
END;
$settings_consumes_pin$;

DO $settings_replay_fails$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.upsert_mandal_settings(
      '22222222-2222-4222-8222-222222222222','Settings replay'
    );
    RAISE EXCEPTION 'Expected settings PIN replay to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$settings_replay_fails$;

-- A Co-Admin may pass the general PIN proof check but still cannot update an
-- Admin-only setting; PIN never grants the Admin role.
SELECT set_config('test.is_admin', 'false', false);
SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
DO $settings_role_check_remains$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.upsert_mandal_settings(
      '22222222-2222-4222-8222-222222222222','Co-Admin attempt'
    );
    RAISE EXCEPTION 'Expected Co-Admin settings mutation to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'only active administrators may update Mandal settings%' THEN RAISE; END IF;
  END;
END;
$settings_role_check_remains$;

SELECT public.test_clear_pin_proofs();
SELECT set_config('test.is_admin', 'true', false);

DO $invite_requires_pin$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.invite_member_to_mandal(
      '22222222-2222-4222-8222-222222222222',
      'member@example.invalid'::citext,'member',repeat('a',64),now()+interval '7 days'
    );
    RAISE EXCEPTION 'Expected invitation creation without PIN to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$invite_requires_pin$;

SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
DO $invite_consumes_pin$
DECLARE v_id uuid;
BEGIN
  v_id := public.invite_member_to_mandal(
    '22222222-2222-4222-8222-222222222222',
    'member@example.invalid'::citext,'member',repeat('b',64),now()+interval '7 days'
  );
  PERFORM set_config('test.invitation_id',v_id::text,false);
END;
$invite_consumes_pin$;

DO $invite_replay_fails$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.invite_member_to_mandal(
      '22222222-2222-4222-8222-222222222222',
      'other@example.invalid'::citext,'member',repeat('c',64),now()+interval '7 days'
    );
    RAISE EXCEPTION 'Expected invitation PIN replay to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$invite_replay_fails$;

DO $revoke_requires_pin$
DECLARE v_message text; v_id uuid;
BEGIN
  v_id := current_setting('test.invitation_id')::uuid;
  BEGIN
    PERFORM public.revoke_invitation(v_id);
    RAISE EXCEPTION 'Expected invitation revocation without PIN to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$revoke_requires_pin$;

SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
DO $revoke_consumes_pin$
DECLARE v_id uuid; v_ok boolean;
BEGIN
  v_id := current_setting('test.invitation_id')::uuid;
  v_ok := public.revoke_invitation(v_id);
  IF v_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'PIN-authorized invitation revocation failed'; END IF;
END;
$revoke_consumes_pin$;

DO $revoke_replay_fails$
DECLARE v_message text; v_id uuid;
BEGIN
  v_id := current_setting('test.invitation_id')::uuid;
  BEGIN
    PERFORM public.revoke_invitation(v_id);
    RAISE EXCEPTION 'Expected invitation revoke PIN replay to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$revoke_replay_fails$;

RESET ROLE;
SELECT 'PIN settings and invitation contract tests passed' AS result;
