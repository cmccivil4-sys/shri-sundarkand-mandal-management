-- Additive, forward-only department support for the five-department ledger.
-- This migration is committed for review only. It has NOT been executed.
BEGIN;

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'OTHER';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.transactions'::regclass
      AND conname = 'transactions_department_check'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_department_check
      CHECK (department IN ('PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER'));
  END IF;
END;
$$;

-- Program transactions are reported under KARYAKRAM_UTSAV without changing
-- their PROGRAM scope or program_id. Existing REGULAR records remain OTHER.
UPDATE public.transactions
SET department = 'KARYAKRAM_UTSAV'
WHERE scope = 'PROGRAM' AND department = 'OTHER';

CREATE INDEX IF NOT EXISTS idx_transactions_mandal_department_date
  ON public.transactions (mandal_id, department, date DESC);

-- Versioned RPC wrappers preserve the existing RPC signatures for older app versions.
-- The original privileged functions continue to enforce existing role checks,
-- PIN-gated client workflows, audit logging, and transaction validation.
CREATE OR REPLACE FUNCTION public.create_mandal_transaction_with_department(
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
  p_document_ref text DEFAULT NULL,
  p_department text DEFAULT 'OTHER'
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions;
  v_department text;
  v_caller_email text;
BEGIN
  v_department := CASE WHEN p_scope = 'PROGRAM' THEN 'KARYAKRAM_UTSAV'
                       ELSE COALESCE(NULLIF(btrim(p_department), ''), 'OTHER') END;
  IF v_department NOT IN ('PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER') THEN
    RAISE EXCEPTION 'Invalid transaction department.';
  END IF;

  v_tx := public.create_mandal_transaction(
    p_mandal_id, p_tx_type, p_date, p_category, p_description, p_amount,
    p_payment_mode, p_scope, p_program_id, p_notes, p_payer,
    p_reference_number, p_receipt_required, p_vendor, p_voucher_number, p_document_ref
  );

  UPDATE public.transactions
  SET department = v_department
  WHERE id = v_tx.id
  RETURNING * INTO v_tx;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.admin_audit_log (mandal_id, actor_user_id, actor_email, action, details)
  VALUES (v_tx.mandal_id, auth.uid(), v_caller_email, 'TRANSACTION_DEPARTMENT_ASSIGNED',
          jsonb_build_object('transaction_id', v_tx.id, 'department', v_department, 'scope', v_tx.scope));

  RETURN v_tx;
END;
$;

CREATE OR REPLACE FUNCTION public.submit_expense_for_approval_with_department(
  p_mandal_id uuid,
  p_date date,
  p_category text,
  p_description text,
  p_amount numeric,
  p_payment_mode text,
  p_scope text,
  p_program_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_vendor text DEFAULT NULL,
  p_voucher_number text DEFAULT NULL,
  p_document_ref text DEFAULT NULL,
  p_department text DEFAULT 'OTHER'
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions;
  v_department text;
  v_caller_email text;
BEGIN
  v_department := CASE WHEN p_scope = 'PROGRAM' THEN 'KARYAKRAM_UTSAV'
                       ELSE COALESCE(NULLIF(btrim(p_department), ''), 'OTHER') END;
  IF v_department NOT IN ('PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER') THEN
    RAISE EXCEPTION 'Invalid transaction department.';
  END IF;

  v_tx := public.submit_expense_for_approval(
    p_mandal_id, p_date, p_category, p_description, p_amount,
    p_payment_mode, p_scope, p_program_id, p_notes, p_vendor,
    p_voucher_number, p_document_ref
  );

  UPDATE public.transactions
  SET department = v_department
  WHERE id = v_tx.id
  RETURNING * INTO v_tx;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.admin_audit_log (mandal_id, actor_user_id, actor_email, action, details)
  VALUES (v_tx.mandal_id, auth.uid(), v_caller_email, 'TRANSACTION_DEPARTMENT_ASSIGNED',
          jsonb_build_object('transaction_id', v_tx.id, 'department', v_department, 'scope', v_tx.scope));

  RETURN v_tx;
END;
$;

CREATE OR REPLACE FUNCTION public.edit_mandal_transaction_with_department(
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
  p_document_ref text DEFAULT NULL,
  p_department text DEFAULT 'OTHER'
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions;
  v_department text;
  v_old_department text;
  v_caller_email text;
BEGIN
  v_department := CASE WHEN p_scope = 'PROGRAM' THEN 'KARYAKRAM_UTSAV'
                       ELSE COALESCE(NULLIF(btrim(p_department), ''), 'OTHER') END;
  IF v_department NOT IN ('PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER') THEN
    RAISE EXCEPTION 'Invalid transaction department.';
  END IF;

  v_tx := public.edit_mandal_transaction(
    p_transaction_id, p_date, p_category, p_description, p_amount,
    p_payment_mode, p_scope, p_program_id, p_notes, p_payer,
    p_reference_number, p_vendor, p_voucher_number, p_document_ref
  );
  v_old_department := v_tx.department;

  UPDATE public.transactions
  SET department = v_department
  WHERE id = v_tx.id
  RETURNING * INTO v_tx;

  IF v_old_department IS DISTINCT FROM v_department THEN
    SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
    INSERT INTO public.admin_audit_log (mandal_id, actor_user_id, actor_email, action, details)
    VALUES (v_tx.mandal_id, auth.uid(), v_caller_email, 'TRANSACTION_DEPARTMENT_CHANGED',
            jsonb_build_object('transaction_id', v_tx.id,
                               'old_department', v_old_department,
                               'new_department', v_department,
                               'scope', v_tx.scope));
  END IF;

  RETURN v_tx;
END;
$;

REVOKE EXECUTE ON FUNCTION public.create_mandal_transaction_with_department(uuid, text, date, text, text, numeric, text, text, uuid, text, text, text, boolean, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_mandal_transaction_with_department(uuid, text, date, text, text, numeric, text, text, uuid, text, text, text, boolean, text, text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.submit_expense_for_approval_with_department(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_expense_for_approval_with_department(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.edit_mandal_transaction_with_department(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_mandal_transaction_with_department(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text, text, text, text) TO authenticated;

COMMIT;
