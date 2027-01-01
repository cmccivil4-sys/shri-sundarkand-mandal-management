SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT set_config('test.is_manager', 'true', false);
SET ROLE authenticated;

DO $test_create_requires_pin$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.create_mandal_transaction(
      '22222222-2222-4222-8222-222222222222','INCOME',current_date,
      'Donation','PIN test',100,'CASH','REGULAR'
    );
    RAISE EXCEPTION 'Expected transaction create without PIN to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$test_create_requires_pin$;

SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
DO $test_create_consumes_pin$
DECLARE v_tx public.transactions;
BEGIN
  v_tx := public.create_mandal_transaction(
    '22222222-2222-4222-8222-222222222222','INCOME',current_date,
    'Donation','PIN test',100,'CASH','REGULAR'
  );
  IF v_tx.id IS NULL THEN RAISE EXCEPTION 'PIN-authorized create did not return a transaction'; END IF;
  PERFORM set_config('test.created_transaction_id', v_tx.id::text, false);
END;
$test_create_consumes_pin$;

DO $test_create_replay_fails$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.create_mandal_transaction(
      '22222222-2222-4222-8222-222222222222','INCOME',current_date,
      'Donation','PIN replay',100,'CASH','REGULAR'
    );
    RAISE EXCEPTION 'Expected transaction create PIN replay to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$test_create_replay_fails$;

DO $test_edit_requires_pin$
DECLARE v_message text; v_id uuid;
BEGIN
  v_id := current_setting('test.created_transaction_id')::uuid;
  BEGIN
    PERFORM public.edit_mandal_transaction(
      v_id,current_date,'Donation','Edit test',125,'CASH','REGULAR'
    );
    RAISE EXCEPTION 'Expected transaction edit without PIN to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$test_edit_requires_pin$;

SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
DO $test_edit_consumes_pin$
DECLARE v_tx public.transactions; v_id uuid;
BEGIN
  v_id := current_setting('test.created_transaction_id')::uuid;
  v_tx := public.edit_mandal_transaction(
    v_id,current_date,'Donation','Edit test',125,'CASH','REGULAR'
  );
  IF v_tx.id IS DISTINCT FROM v_id THEN RAISE EXCEPTION 'PIN-authorized edit did not return the target transaction'; END IF;
END;
$test_edit_consumes_pin$;

DO $test_edit_replay_fails$
DECLARE v_message text; v_id uuid;
BEGIN
  v_id := current_setting('test.created_transaction_id')::uuid;
  BEGIN
    PERFORM public.edit_mandal_transaction(
      v_id,current_date,'Donation','Edit replay',125,'CASH','REGULAR'
    );
    RAISE EXCEPTION 'Expected transaction edit PIN replay to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$test_edit_replay_fails$;

-- A proof belonging to another user must not authorize the current caller.
SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333');
DO $test_cross_user_proof_fails$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.create_mandal_transaction(
      '22222222-2222-4222-8222-222222222222','INCOME',current_date,
      'Donation','Cross-user proof',100,'CASH','REGULAR'
    );
    RAISE EXCEPTION 'Expected cross-user PIN proof to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'fresh one-time PIN proof required%' THEN RAISE; END IF;
  END;
END;
$test_cross_user_proof_fails$;

-- PIN proof never replaces the independent Admin/Co-Admin role check.
SELECT public.test_seed_pin_proof('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
SELECT set_config('test.is_manager', 'false', false);
DO $test_insufficient_role_fails$
DECLARE v_message text;
BEGIN
  BEGIN
    PERFORM public.create_mandal_transaction(
      '22222222-2222-4222-8222-222222222222','INCOME',current_date,
      'Donation','Role test',100,'CASH','REGULAR'
    );
    RAISE EXCEPTION 'Expected non-manager to fail';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'PIN proof actor or role mismatch%' THEN RAISE; END IF;
  END;
END;
$test_insufficient_role_fails$;

RESET ROLE;

DO $private_impl_is_not_executable$
BEGIN
  IF has_function_privilege(
    'authenticated',
    'public.create_mandal_transaction_without_pin(uuid,text,date,text,text,numeric,text,text,uuid,text,text,text,boolean,text,text,text)'::regprocedure,
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.edit_mandal_transaction_without_pin(uuid,date,text,text,numeric,text,text,uuid,text,text,text,text,text,text)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Authenticated role can execute a private PIN-bypass implementation';
  END IF;
END;
$private_impl_is_not_executable$;

SELECT 'PIN transaction mutation contract tests passed' AS result;
