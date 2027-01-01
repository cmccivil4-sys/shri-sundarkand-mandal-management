-- Isolated PostgreSQL contract test for server-side PIN enforcement on
-- transaction create/edit RPCs. This fixture never connects to Supabase.
CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL
);

CREATE OR REPLACE FUNCTION auth.role()
RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '') $$;

CREATE OR REPLACE FUNCTION public.is_current_user_account_manager(p_mandal_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT COALESCE(current_setting('test.is_manager', true), 'false') = 'true' $$;

CREATE OR REPLACE FUNCTION public.consume_recent_user_pin(p_mandal_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id
     OR NOT public.is_current_user_account_manager(p_mandal_id) THEN
    RAISE EXCEPTION 'PIN proof actor or role mismatch';
  END IF;
  IF COALESCE(current_setting('test.pin_fresh', true), 'false') <> 'true'
     OR current_setting('test.pin_user', true) IS DISTINCT FROM p_user_id::text THEN
    RAISE EXCEPTION 'fresh one-time PIN proof required';
  END IF;
  PERFORM set_config('test.pin_fresh', 'false', true);
  RETURN true;
END;
$function$;

-- Minimal stand-ins for the live implementations. The migration renames these
-- functions and wraps them; business validation remains delegated to them.
CREATE OR REPLACE FUNCTION public.create_mandal_transaction(
  p_mandal_id uuid,
  p_tx_type text,
  p_date date,
  p_category text,
  p_description text,
  p_amount numeric,
  p_payment_mode text,
  p_scope text,
  p_program_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_payer text DEFAULT NULL,
  p_reference_number text DEFAULT NULL,
  p_receipt_required boolean DEFAULT false,
  p_vendor text DEFAULT NULL,
  p_voucher_number text DEFAULT NULL,
  p_document_ref text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_tx public.transactions;
BEGIN
  INSERT INTO public.transactions(mandal_id)
  VALUES (p_mandal_id)
  RETURNING * INTO v_tx;
  RETURN v_tx;
END;
$function$;

CREATE OR REPLACE FUNCTION public.edit_mandal_transaction(
  p_transaction_id uuid,
  p_date date,
  p_category text,
  p_description text,
  p_amount numeric,
  p_payment_mode text,
  p_scope text,
  p_program_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_payer text DEFAULT NULL,
  p_reference_number text DEFAULT NULL,
  p_vendor text DEFAULT NULL,
  p_voucher_number text DEFAULT NULL,
  p_document_ref text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_tx public.transactions;
BEGIN
  SELECT * INTO v_tx FROM public.transactions WHERE id = p_transaction_id;
  RETURN v_tx;
END;
$function$;

-- The test runner applies the migration before this file. Use a manager JWT.
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT set_config('test.is_manager', 'true', false);
SELECT set_config('test.pin_user', '11111111-1111-4111-8111-111111111111', false);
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

SELECT set_config('test.pin_fresh', 'true', false);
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

SELECT set_config('test.pin_fresh', 'true', false);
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

-- A fresh proof belonging to another user must not authorize this caller.
SELECT set_config('test.pin_fresh', 'true', false);
SELECT set_config('test.pin_user', '33333333-3333-4333-8333-333333333333', false);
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
    IF v_message NOT LIKE 'PIN proof actor or role mismatch%' THEN RAISE; END IF;
  END;
END;
$test_cross_user_proof_fails$;

-- PIN proof never replaces the independent Admin/Co-Admin role check.
SELECT set_config('test.pin_user', '11111111-1111-4111-8111-111111111111', false);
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
