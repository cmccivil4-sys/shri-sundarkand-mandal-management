-- Enforce the same one-time Admin/Co-Admin PIN proof on the transaction
-- RPCs that the app already prompts for in IncomeForm and ExpenseForm.
-- The original implementations are retained as private implementation
-- functions; the public PostgREST RPCs become PIN-enforcing wrappers.
BEGIN;

ALTER FUNCTION public.create_mandal_transaction(
  uuid, text, date, text, text, numeric, text, text, uuid, text, text, text,
  boolean, text, text, text
) RENAME TO create_mandal_transaction_without_pin;

ALTER FUNCTION public.edit_mandal_transaction(
  uuid, date, text, text, numeric, text, text, uuid, text, text, text, text,
  text, text
) RENAME TO edit_mandal_transaction_without_pin;

-- Only the public wrappers may call the retained private implementations.
REVOKE ALL ON FUNCTION public.create_mandal_transaction_without_pin(
  uuid, text, date, text, text, numeric, text, text, uuid, text, text, text,
  boolean, text, text, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.edit_mandal_transaction_without_pin(
  uuid, date, text, text, numeric, text, text, uuid, text, text, text, text,
  text, text
) FROM PUBLIC, anon, authenticated;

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
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Direct approved transaction creation is Admin-only. Co-Admins must use
  -- the separate expense submission/approval workflow.
  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Only Admin may create direct transactions; Co-Admin expenses must be submitted for approval.';
  END IF;

  -- Consumed in the same transaction as the underlying insert. If validation
  -- or insertion fails, PostgreSQL rolls the proof consumption back as well.
  PERFORM public.consume_recent_user_pin(p_mandal_id, auth.uid());

  RETURN public.create_mandal_transaction_without_pin(
    p_mandal_id, p_tx_type, p_date, p_category, p_description, p_amount,
    p_payment_mode, p_scope, p_program_id, p_notes, p_payer,
    p_reference_number, p_receipt_required, p_vendor, p_voucher_number,
    p_document_ref
  );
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
DECLARE
  v_mandal_id uuid;
  v_tx_type text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Lock and resolve the transaction's Mandal before consuming proof. The
  -- delegated implementation rechecks role, status, and all business rules.
  SELECT t.mandal_id, t.tx_type
    INTO v_mandal_id, v_tx_type
  FROM public.transactions AS t
  WHERE t.id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF v_tx_type = 'INCOME' AND NOT public.is_current_admin(v_mandal_id) THEN
    RAISE EXCEPTION 'Only Admin may edit income transactions.';
  END IF;

  PERFORM public.consume_recent_user_pin(v_mandal_id, auth.uid());

  RETURN public.edit_mandal_transaction_without_pin(
    p_transaction_id, p_date, p_category, p_description, p_amount,
    p_payment_mode, p_scope, p_program_id, p_notes, p_payer,
    p_reference_number, p_vendor, p_voucher_number, p_document_ref
  );
END;
$function$;

ALTER FUNCTION public.create_mandal_transaction(
  uuid, text, date, text, text, numeric, text, text, uuid, text, text, text,
  boolean, text, text, text
) OWNER TO postgres;
ALTER FUNCTION public.edit_mandal_transaction(
  uuid, date, text, text, numeric, text, text, uuid, text, text, text, text,
  text, text
) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.create_mandal_transaction(
  uuid, text, date, text, text, numeric, text, text, uuid, text, text, text,
  boolean, text, text, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.edit_mandal_transaction(
  uuid, date, text, text, numeric, text, text, uuid, text, text, text, text,
  text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_mandal_transaction(
  uuid, text, date, text, text, numeric, text, text, uuid, text, text, text,
  boolean, text, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.edit_mandal_transaction(
  uuid, date, text, text, numeric, text, text, uuid, text, text, text, text,
  text, text
) TO authenticated;

DO $pin_transaction_rpc_contract$
BEGIN
  IF pg_get_functiondef(
    'public.create_mandal_transaction(uuid,text,date,text,text,numeric,text,text,uuid,text,text,text,boolean,text,text,text)'::regprocedure
  ) NOT ILIKE '%consume_recent_user_pin%'
  OR pg_get_functiondef(
    'public.edit_mandal_transaction(uuid,date,text,text,numeric,text,text,uuid,text,text,text,text,text,text)'::regprocedure
  ) NOT ILIKE '%consume_recent_user_pin%' THEN
    RAISE EXCEPTION 'Both transaction mutation RPCs must enforce one-time PIN proof';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'public.create_mandal_transaction_without_pin(uuid,text,date,text,text,numeric,text,text,uuid,text,text,text,boolean,text,text,text)'::regprocedure,
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.edit_mandal_transaction_without_pin(uuid,date,text,text,numeric,text,text,uuid,text,text,text,text,text,text)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Authenticated callers must not execute the private transaction implementations directly';
  END IF;

  IF NOT has_function_privilege(
    'authenticated',
    'public.create_mandal_transaction(uuid,text,date,text,text,numeric,text,text,uuid,text,text,text,boolean,text,text,text)'::regprocedure,
    'EXECUTE'
  ) OR NOT has_function_privilege(
    'authenticated',
    'public.edit_mandal_transaction(uuid,date,text,text,numeric,text,text,uuid,text,text,text,text,text,text)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Authenticated callers must retain EXECUTE on the PIN-enforcing transaction wrappers';
  END IF;

  IF has_function_privilege(
    'anon',
    'public.create_mandal_transaction(uuid,text,date,text,text,numeric,text,text,uuid,text,text,text,boolean,text,text,text)'::regprocedure,
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.edit_mandal_transaction(uuid,date,text,text,numeric,text,text,uuid,text,text,text,text,text,text)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'anon must not execute transaction mutation wrappers';
  END IF;
END;
$pin_transaction_rpc_contract$;

NOTIFY pgrst, 'reload schema';

COMMIT;
