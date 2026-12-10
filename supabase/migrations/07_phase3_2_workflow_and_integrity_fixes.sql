-- 07_phase3_2_workflow_and_integrity_fixes.sql – Phase 3.2 Workflow, Remediation & Hardening Fixes
-- Project: Shri Sundarkand Mandal Hisab Vyavasthapan
-- Dependencies:
--   * Must run after 06_phase3_1_rpc_rls_and_security_corrections.sql.
--   * Clean-install sequence: 01 -> 02 -> 05 -> 06 -> 07 (03 and 04 remain superseded).
-- SAFETY NOTICE:
--   * Strictly forward-only, transactional, idempotent, and contains NO DROP TABLE or TRUNCATE.
--   * Preserves all existing historical records, constraints, RLS, and append-only audit logs.
--   * Do NOT execute without explicit authorization and database backup.

BEGIN;

-- ============================================================================
-- 1. M1: LEGACY TRANSACTION INTEGRITY REMEDIATION & CLASSIFICATION GUARDS
-- ============================================================================

-- Read-only admin queue listing rows with NOT VALID constraint defects or
-- unclassified legacy tx_type so admins can remediate without guessing data.
CREATE OR REPLACE FUNCTION public.get_legacy_remediation_queue(p_mandal_id uuid)
RETURNS TABLE (
  id uuid,
  tx_type text,
  date date,
  category text,
  description text,
  amount numeric,
  scope text,
  program_id uuid,
  cancelled boolean,
  cancel_reason text,
  receipt_number text,
  has_blank_cancel_reason boolean,
  has_invalid_program boolean,
  needs_tx_type_classification boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may inspect the legacy remediation queue.';
  END IF;

  RETURN QUERY
  SELECT
    t.id,
    t.tx_type,
    t.date,
    t.category,
    t.description,
    t.amount,
    t.scope,
    t.program_id,
    t.cancelled,
    t.cancel_reason,
    t.receipt_number,
    (t.cancelled = true AND (t.cancel_reason IS NULL OR length(btrim(t.cancel_reason)) = 0)) AS has_blank_cancel_reason,
    (
      t.program_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.programs p
        WHERE p.id = t.program_id AND p.mandal_id = t.mandal_id
      )
    ) AS has_invalid_program,
    (t.tx_type IS NULL) AS needs_tx_type_classification
  FROM public.transactions t
  WHERE t.mandal_id = p_mandal_id
    AND (
      t.tx_type IS NULL
      OR (t.cancelled = true AND (t.cancel_reason IS NULL OR length(btrim(t.cancel_reason)) = 0))
      OR (
        t.program_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.programs p
          WHERE p.id = t.program_id AND p.mandal_id = t.mandal_id
        )
      )
    )
  ORDER BY t.date ASC, t.created_at ASC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_legacy_remediation_queue(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_legacy_remediation_queue(uuid) TO authenticated;

-- Upgrade get_legacy_reconciliation_status(uuid) to surface remediation defects alongside tx_type NULLs.
-- JSON contract & backward compatibility:
--   * Preserves all 6 Migration 06 keys: unclassified_active_count, unclassified_cancelled_count,
--     unclassified_total_count, unclassified_active_amount, unclassified_with_receipt_count,
--     and is_fully_reconciled.
--   * Adds remediation counters: blank_cancel_reason_count, invalid_program_count,
--     remediation_required_count, plus is_tx_type_reconciled (unclassified_total_count = 0).
--   * Semantics of is_fully_reconciled in Migration 07: intentionally true ONLY when BOTH
--     unclassified_total_count = 0 AND remediation_required_count = 0 (all legacy tx_type NULLs
--     and NOT VALID constraint defects are reconciled so constraints can be validated safely).
CREATE OR REPLACE FUNCTION public.get_legacy_reconciliation_status(p_mandal_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_unclassified_active_count bigint;
  v_unclassified_cancelled_count bigint;
  v_unclassified_active_amount numeric;
  v_unclassified_with_receipt bigint;
  v_blank_cancel_reason_count bigint;
  v_invalid_program_count bigint;
  v_remediation_required_count bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may inspect legacy reconciliation status.';
  END IF;

  SELECT
    count(*) FILTER (WHERE t.tx_type IS NULL AND NOT t.cancelled),
    count(*) FILTER (WHERE t.tx_type IS NULL AND t.cancelled),
    COALESCE(sum(t.amount) FILTER (WHERE t.tx_type IS NULL AND NOT t.cancelled), 0),
    count(*) FILTER (WHERE t.tx_type IS NULL AND t.receipt_number IS NOT NULL),
    count(*) FILTER (WHERE t.cancelled = true AND (t.cancel_reason IS NULL OR length(btrim(t.cancel_reason)) = 0)),
    count(*) FILTER (
      WHERE t.program_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.programs p
          WHERE p.id = t.program_id AND p.mandal_id = t.mandal_id
        )
    ),
    count(*) FILTER (
      WHERE (t.cancelled = true AND (t.cancel_reason IS NULL OR length(btrim(t.cancel_reason)) = 0))
         OR (
           t.program_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM public.programs p
             WHERE p.id = t.program_id AND p.mandal_id = t.mandal_id
           )
         )
    )
  INTO
    v_unclassified_active_count,
    v_unclassified_cancelled_count,
    v_unclassified_active_amount,
    v_unclassified_with_receipt,
    v_blank_cancel_reason_count,
    v_invalid_program_count,
    v_remediation_required_count
  FROM public.transactions t
  WHERE t.mandal_id = p_mandal_id;

  RETURN jsonb_build_object(
    'unclassified_active_count', COALESCE(v_unclassified_active_count, 0),
    'unclassified_cancelled_count', COALESCE(v_unclassified_cancelled_count, 0),
    'unclassified_total_count', COALESCE(v_unclassified_active_count, 0) + COALESCE(v_unclassified_cancelled_count, 0),
    'unclassified_active_amount', COALESCE(v_unclassified_active_amount, 0),
    'unclassified_with_receipt_count', COALESCE(v_unclassified_with_receipt, 0),
    'blank_cancel_reason_count', COALESCE(v_blank_cancel_reason_count, 0),
    'invalid_program_count', COALESCE(v_invalid_program_count, 0),
    'remediation_required_count', COALESCE(v_remediation_required_count, 0),
    'is_tx_type_reconciled', (COALESCE(v_unclassified_active_count, 0) + COALESCE(v_unclassified_cancelled_count, 0)) = 0,
    'is_fully_reconciled', (
      COALESCE(v_unclassified_active_count, 0)
      + COALESCE(v_unclassified_cancelled_count, 0)
      + COALESCE(v_remediation_required_count, 0)
    ) = 0
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_legacy_reconciliation_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_legacy_reconciliation_status(uuid) TO authenticated;

-- Safe, strictly scoped remediation RPC for legacy rows failing NOT VALID constraints
CREATE OR REPLACE FUNCTION public.remediate_legacy_transaction(
  p_transaction_id uuid,
  p_remediation_reason text,
  p_cancel_reason text DEFAULT NULL,
  p_scope text DEFAULT NULL,
  p_program_id uuid DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old public.transactions;
  v_new public.transactions;
  v_caller_email text;
  v_has_blank_cancel_reason boolean := false;
  v_has_invalid_program boolean := false;
  v_new_cancel_reason text;
  v_new_scope text;
  v_new_program_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_remediation_reason IS NULL OR length(btrim(p_remediation_reason)) = 0 THEN
    RAISE EXCEPTION 'Remediation reason is mandatory for audit reconciliation.';
  END IF;

  SELECT * INTO v_old
  FROM public.transactions
  WHERE id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF NOT public.is_current_admin(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may remediate legacy transactions.';
  END IF;

  v_has_blank_cancel_reason := (
    v_old.cancelled = true
    AND (v_old.cancel_reason IS NULL OR length(btrim(v_old.cancel_reason)) = 0)
  );

  v_has_invalid_program := (
    v_old.program_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.programs p
      WHERE p.id = v_old.program_id AND p.mandal_id = v_old.mandal_id
    )
  );

  IF NOT v_has_blank_cancel_reason AND NOT v_has_invalid_program THEN
    RAISE EXCEPTION 'Transaction has no legacy cancel_reason or cross-Mandal program_id integrity defect requiring remediation.';
  END IF;

  -- Validate and resolve cancel_reason without inventing defaults
  IF v_has_blank_cancel_reason THEN
    IF p_cancel_reason IS NULL OR length(btrim(p_cancel_reason)) = 0 THEN
      RAISE EXCEPTION 'Explicit non-empty p_cancel_reason is required to remediate a cancelled transaction with a blank reason.';
    END IF;
    v_new_cancel_reason := btrim(p_cancel_reason);
  ELSE
    IF p_cancel_reason IS NOT NULL AND length(btrim(p_cancel_reason)) > 0 THEN
      RAISE EXCEPTION 'Existing cancel_reason cannot be overwritten through remediation.';
    END IF;
    v_new_cancel_reason := v_old.cancel_reason;
  END IF;

  -- Validate and resolve scope/program_id without guessing
  IF v_has_invalid_program THEN
    v_new_scope := COALESCE(NULLIF(btrim(p_scope), ''), v_old.scope);
    IF v_new_scope IS NULL OR v_new_scope NOT IN ('REGULAR', 'PROGRAM') THEN
      RAISE EXCEPTION 'Invalid p_scope: must be REGULAR or PROGRAM.';
    END IF;

    IF v_new_scope = 'PROGRAM' THEN
      IF p_program_id IS NULL THEN
        RAISE EXCEPTION 'Replacement p_program_id belonging to the same Mandal is required when scope is PROGRAM.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.programs p
        WHERE p.id = p_program_id AND p.mandal_id = v_old.mandal_id
      ) THEN
        RAISE EXCEPTION 'Replacement program_id does not belong to this transaction Mandal.';
      END IF;
      v_new_program_id := p_program_id;
    ELSE
      IF p_program_id IS NOT NULL THEN
        RAISE EXCEPTION 'p_program_id must be NULL when remediating scope to REGULAR.';
      END IF;
      v_new_program_id := NULL;
    END IF;
  ELSE
    IF (p_scope IS NOT NULL AND btrim(p_scope) IS DISTINCT FROM v_old.scope)
       OR (p_program_id IS NOT NULL AND p_program_id IS DISTINCT FROM v_old.program_id) THEN
      RAISE EXCEPTION 'Valid scope and program_id cannot be modified through remediation.';
    END IF;
    v_new_scope := v_old.scope;
    v_new_program_id := v_old.program_id;
  END IF;

  -- Preserves id, mandal_id, date, category, description, amount, payment_mode,
  -- receipt_number, created_by, created_at, cancelled, cancelled_at, approved_at, tx_type.
  UPDATE public.transactions
  SET cancel_reason = v_new_cancel_reason,
      scope = v_new_scope,
      program_id = v_new_program_id,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = v_old.id
  RETURNING * INTO v_new;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    v_old.mandal_id,
    auth.uid(),
    v_caller_email,
    'LEGACY_TRANSACTION_REMEDIATED',
    jsonb_build_object(
      'transaction_id', v_old.id,
      'reason', btrim(p_remediation_reason),
      'defects_remediated', jsonb_build_object(
        'blank_cancel_reason', v_has_blank_cancel_reason,
        'invalid_program_id', v_has_invalid_program
      ),
      'before', jsonb_build_object(
        'cancel_reason', v_old.cancel_reason,
        'scope', v_old.scope,
        'program_id', v_old.program_id,
        'tx_type', v_old.tx_type
      ),
      'after', jsonb_build_object(
        'cancel_reason', v_new.cancel_reason,
        'scope', v_new.scope,
        'program_id', v_new.program_id,
        'tx_type', v_new.tx_type
      )
    )
  );

  RETURN v_new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.remediate_legacy_transaction(uuid, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remediate_legacy_transaction(uuid, text, text, text, uuid) TO authenticated;

-- Update classify_legacy_transaction() with pre-classification remediation checks & L1 GUC reset
CREATE OR REPLACE FUNCTION public.classify_legacy_transaction(
  p_transaction_id uuid,
  p_tx_type text,
  p_reason text,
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
AS $$
DECLARE
  v_old public.transactions;
  v_new public.transactions;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_tx_type IS NULL OR p_tx_type NOT IN ('INCOME', 'EXPENSE') THEN
    RAISE EXCEPTION 'Invalid tx_type: must be INCOME or EXPENSE.';
  END IF;

  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Classification reason/verification reference is mandatory for audit reconciliation.';
  END IF;

  SELECT * INTO v_old FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF NOT public.is_current_admin(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may classify legacy transactions.';
  END IF;

  IF v_old.tx_type IS NOT NULL THEN
    RAISE EXCEPTION 'Transaction is already classified as % and cannot be re-classified.', v_old.tx_type;
  END IF;

  -- Require explicit manual remediation of NOT VALID constraint defects before classification
  IF v_old.cancelled = true AND (v_old.cancel_reason IS NULL OR length(btrim(v_old.cancel_reason)) = 0) THEN
    RAISE EXCEPTION 'Legacy cancelled transaction has a blank cancel_reason and requires manual remediation via remediate_legacy_transaction() before classification.';
  END IF;

  IF v_old.program_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.programs p
    WHERE p.id = v_old.program_id AND p.mandal_id = v_old.mandal_id
  ) THEN
    RAISE EXCEPTION 'Legacy transaction references an invalid or cross-Mandal program_id and requires manual remediation via remediate_legacy_transaction() before classification.';
  END IF;

  IF p_tx_type = 'EXPENSE' AND v_old.receipt_number IS NOT NULL THEN
    RAISE EXCEPTION 'Transaction carries receipt number % and violates EXPENSE non-receipt constraint. Verify source document or classify as INCOME.', v_old.receipt_number;
  END IF;

  -- L1: Enable transaction-local classification guard and reset immediately after UPDATE (including on error)
  PERFORM set_config('app.legacy_tx_classification', 'true', true);
  BEGIN
    UPDATE public.transactions
    SET tx_type = p_tx_type,
        approval_status = CASE WHEN p_tx_type = 'INCOME' THEN 'APPROVED' ELSE COALESCE(approval_status, 'APPROVED') END,
        approved_by = COALESCE(approved_by, auth.uid()),
        approved_at = COALESCE(approved_at, now()),
        payer = CASE WHEN p_tx_type = 'INCOME' THEN COALESCE(NULLIF(btrim(p_payer), ''), payer) ELSE NULL END,
        reference_number = CASE WHEN p_tx_type = 'INCOME' THEN COALESCE(NULLIF(btrim(p_reference_number), ''), reference_number) ELSE NULL END,
        vendor = CASE WHEN p_tx_type = 'EXPENSE' THEN COALESCE(NULLIF(btrim(p_vendor), ''), vendor) ELSE NULL END,
        voucher_number = CASE WHEN p_tx_type = 'EXPENSE' THEN COALESCE(NULLIF(btrim(p_voucher_number), ''), voucher_number) ELSE NULL END,
        document_ref = CASE WHEN p_tx_type = 'EXPENSE' THEN COALESCE(NULLIF(btrim(p_document_ref), ''), document_ref) ELSE NULL END,
        legacy_classified_at = now(),
        legacy_classified_by = auth.uid(),
        updated_by = auth.uid(),
        updated_at = now()
    WHERE id = v_old.id
    RETURNING * INTO v_new;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.legacy_tx_classification', 'false', true);
    RAISE;
  END;
  PERFORM set_config('app.legacy_tx_classification', 'false', true);

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    v_old.mandal_id,
    auth.uid(),
    v_caller_email,
    'LEGACY_TX_TYPE_CLASSIFIED',
    jsonb_build_object(
      'transaction_id', v_old.id,
      'reason', btrim(p_reason),
      'before', jsonb_build_object(
        'tx_type', v_old.tx_type,
        'approval_status', v_old.approval_status,
        'receipt_number', v_old.receipt_number,
        'payer', v_old.payer,
        'vendor', v_old.vendor
      ),
      'after', jsonb_build_object(
        'tx_type', v_new.tx_type,
        'approval_status', v_new.approval_status,
        'receipt_number', v_new.receipt_number,
        'payer', v_new.payer,
        'reference_number', v_new.reference_number,
        'vendor', v_new.vendor,
        'voucher_number', v_new.voucher_number,
        'document_ref', v_new.document_ref
      )
    )
  );

  RETURN v_new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.classify_legacy_transaction(uuid, text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.classify_legacy_transaction(uuid, text, text, text, text, text, text, text) TO authenticated;

-- ============================================================================
-- 2. M2: PENDING EXPENSE EDITING LOCK & MODIFIER/REVIEWER SEPARATION
-- ============================================================================

-- Block editing PENDING expenses through edit_mandal_transaction()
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
AS $$
DECLARE
  v_old public.transactions;
  v_new public.transactions;
  v_caller_email text;
  v_changed_fields text[] := ARRAY[]::text[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_old FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF NOT public.is_current_admin(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may edit transactions.';
  END IF;

  IF v_old.tx_type IS NULL THEN
    RAISE EXCEPTION 'Legacy transaction has unclassified tx_type; classify it via classify_legacy_transaction() before editing.';
  END IF;

  IF v_old.cancelled THEN
    RAISE EXCEPTION 'Cancelled transactions cannot be edited.';
  END IF;

  IF v_old.approval_status = 'PENDING' THEN
    RAISE EXCEPTION 'Pending expense requests cannot be edited; reject or cancel the request and resubmit it through the authorized workflow.';
  END IF;

  IF v_old.approval_status = 'REJECTED' THEN
    RAISE EXCEPTION 'Rejected expense requests cannot be edited.';
  END IF;

  IF p_date IS NULL OR length(btrim(COALESCE(p_category, ''))) = 0 OR length(btrim(COALESCE(p_description, ''))) = 0 THEN
    RAISE EXCEPTION 'Date, category, and description are required.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid transaction amount: must be greater than zero.';
  END IF;

  IF p_payment_mode IS NULL OR p_payment_mode NOT IN ('CASH', 'BANK', 'UPI')
     OR p_scope IS NULL OR p_scope NOT IN ('REGULAR', 'PROGRAM') THEN
    RAISE EXCEPTION 'Invalid payment_mode or scope.';
  END IF;

  IF p_scope = 'PROGRAM' THEN
    IF p_program_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.programs WHERE id = p_program_id AND mandal_id = v_old.mandal_id
    ) THEN
      RAISE EXCEPTION 'Program does not belong to the transaction Mandal.';
    END IF;
  ELSIF p_program_id IS NOT NULL THEN
    RAISE EXCEPTION 'Program ID must be null for REGULAR scope transactions.';
  END IF;

  UPDATE public.transactions
  SET date = p_date,
      category = btrim(p_category),
      description = btrim(p_description),
      amount = p_amount,
      payment_mode = p_payment_mode,
      scope = p_scope,
      program_id = p_program_id,
      notes = NULLIF(btrim(p_notes), ''),
      payer = CASE WHEN v_old.tx_type = 'INCOME' THEN NULLIF(btrim(p_payer), '') ELSE NULL END,
      reference_number = CASE WHEN v_old.tx_type = 'INCOME' THEN NULLIF(btrim(p_reference_number), '') ELSE NULL END,
      vendor = CASE WHEN v_old.tx_type = 'EXPENSE' THEN NULLIF(btrim(p_vendor), '') ELSE NULL END,
      voucher_number = CASE WHEN v_old.tx_type = 'EXPENSE' THEN NULLIF(btrim(p_voucher_number), '') ELSE NULL END,
      document_ref = CASE WHEN v_old.tx_type = 'EXPENSE' THEN NULLIF(btrim(p_document_ref), '') ELSE NULL END,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = v_old.id
  RETURNING * INTO v_new;

  IF v_new.date IS DISTINCT FROM v_old.date THEN v_changed_fields := array_append(v_changed_fields, 'date'); END IF;
  IF v_new.category IS DISTINCT FROM v_old.category THEN v_changed_fields := array_append(v_changed_fields, 'category'); END IF;
  IF v_new.description IS DISTINCT FROM v_old.description THEN v_changed_fields := array_append(v_changed_fields, 'description'); END IF;
  IF v_new.amount IS DISTINCT FROM v_old.amount THEN v_changed_fields := array_append(v_changed_fields, 'amount'); END IF;
  IF v_new.payment_mode IS DISTINCT FROM v_old.payment_mode THEN v_changed_fields := array_append(v_changed_fields, 'payment_mode'); END IF;
  IF v_new.scope IS DISTINCT FROM v_old.scope THEN v_changed_fields := array_append(v_changed_fields, 'scope'); END IF;
  IF v_new.program_id IS DISTINCT FROM v_old.program_id THEN v_changed_fields := array_append(v_changed_fields, 'program_id'); END IF;
  IF v_new.notes IS DISTINCT FROM v_old.notes THEN v_changed_fields := array_append(v_changed_fields, 'notes'); END IF;
  IF v_new.payer IS DISTINCT FROM v_old.payer THEN v_changed_fields := array_append(v_changed_fields, 'payer'); END IF;
  IF v_new.reference_number IS DISTINCT FROM v_old.reference_number THEN v_changed_fields := array_append(v_changed_fields, 'reference_number'); END IF;
  IF v_new.vendor IS DISTINCT FROM v_old.vendor THEN v_changed_fields := array_append(v_changed_fields, 'vendor'); END IF;
  IF v_new.voucher_number IS DISTINCT FROM v_old.voucher_number THEN v_changed_fields := array_append(v_changed_fields, 'voucher_number'); END IF;
  IF v_new.document_ref IS DISTINCT FROM v_old.document_ref THEN v_changed_fields := array_append(v_changed_fields, 'document_ref'); END IF;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    v_old.mandal_id,
    auth.uid(),
    v_caller_email,
    'TRANSACTION_EDITED',
    jsonb_build_object(
      'transaction_id', v_old.id,
      'tx_type', v_old.tx_type,
      'receipt_number', v_old.receipt_number,
      'changed_fields', to_jsonb(v_changed_fields),
      'before', jsonb_build_object(
        'date', v_old.date,
        'category', v_old.category,
        'description', v_old.description,
        'amount', v_old.amount,
        'payment_mode', v_old.payment_mode,
        'scope', v_old.scope,
        'program_id', v_old.program_id,
        'notes', v_old.notes,
        'payer', v_old.payer,
        'reference_number', v_old.reference_number,
        'vendor', v_old.vendor,
        'voucher_number', v_old.voucher_number,
        'document_ref', v_old.document_ref,
        'approval_status', v_old.approval_status
      ),
      'after', jsonb_build_object(
        'date', v_new.date,
        'category', v_new.category,
        'description', v_new.description,
        'amount', v_new.amount,
        'payment_mode', v_new.payment_mode,
        'scope', v_new.scope,
        'program_id', v_new.program_id,
        'notes', v_new.notes,
        'payer', v_new.payer,
        'reference_number', v_new.reference_number,
        'vendor', v_new.vendor,
        'voucher_number', v_new.voucher_number,
        'document_ref', v_new.document_ref,
        'approval_status', v_new.approval_status
      )
    )
  );

  RETURN v_new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.edit_mandal_transaction(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_mandal_transaction(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text, text, text) TO authenticated;

-- Enforce reviewer cannot review expenses they submitted (with >=2 admins) OR personally modified (updated_by)
CREATE OR REPLACE FUNCTION public.review_expense_transaction(
  p_transaction_id uuid,
  p_decision text,
  p_notes text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions;
  v_updated public.transactions;
  v_admin_count integer;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'Invalid decision: must be APPROVED or REJECTED.';
  END IF;

  SELECT * INTO v_tx FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF NOT public.is_current_admin(v_tx.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may approve or reject expenses.';
  END IF;

  IF v_tx.tx_type IS DISTINCT FROM 'EXPENSE'
     OR v_tx.approval_status IS DISTINCT FROM 'PENDING'
     OR v_tx.cancelled IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Only active PENDING expense transactions may be reviewed.';
  END IF;

  -- Block any reviewer who personally modified this pending expense (e.g., pre-07 edit)
  IF v_tx.updated_by IS NOT NULL AND v_tx.updated_by = auth.uid() THEN
    RAISE EXCEPTION 'Dual control rule: a reviewer cannot approve or reject an expense transaction they personally modified. Reject/cancel and resubmit.';
  END IF;

  SELECT count(*) INTO v_admin_count
  FROM public.mandal_members
  WHERE mandal_id = v_tx.mandal_id AND role = 'admin' AND is_active = true;

  IF v_admin_count >= 2 AND v_tx.created_by = auth.uid() THEN
    RAISE EXCEPTION 'Dual control rule: with multiple admins, a second admin must review expenses you submitted.';
  END IF;

  UPDATE public.transactions
  SET approval_status = p_decision,
      approved_by = auth.uid(),
      approved_at = now(),
      approval_notes = NULLIF(btrim(p_notes), ''),
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = v_tx.id
  RETURNING * INTO v_updated;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, action, details
  ) VALUES (
    v_tx.mandal_id,
    auth.uid(),
    v_tx.created_by,
    v_caller_email,
    CASE WHEN p_decision = 'APPROVED' THEN 'EXPENSE_APPROVED' ELSE 'EXPENSE_REJECTED' END,
    jsonb_build_object('transaction_id', v_tx.id, 'amount', v_tx.amount, 'notes', p_notes)
  );

  RETURN v_updated;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.review_expense_transaction(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_expense_transaction(uuid, text, text) TO authenticated;

-- ============================================================================
-- 3. L3: PREVENT INVITING ALREADY-ACTIVE MANDAL MEMBERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.invite_member_to_mandal(
  p_mandal_id uuid,
  p_email citext,
  p_role text,
  p_token_hash text,
  p_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invite_id uuid;
  v_caller_email text;
  v_max_members integer;
  v_active_members integer;
  v_pending_invites integer;
  v_superseded_invite_ids uuid[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may invite new members.';
  END IF;

  IF p_role IS NULL OR p_role <> 'member' THEN
    RAISE EXCEPTION 'Invalid role: invitations may only grant member access.';
  END IF;

  IF p_email IS NULL OR length(btrim(p_email::text)) < 5 OR position('@' IN p_email::text) = 0 THEN
    RAISE EXCEPTION 'Valid recipient email is required.';
  END IF;

  IF p_email::text ~ '\s' THEN
    RAISE EXCEPTION 'Recipient email must not contain whitespace.';
  END IF;

  IF p_token_hash IS NULL OR length(p_token_hash) < 64 THEN
    RAISE EXCEPTION 'Invalid invitation token hash.';
  END IF;

  IF p_expires_at IS NULL OR p_expires_at <= now() THEN
    RAISE EXCEPTION 'Invalid expiration: expires_at must be in the future.';
  END IF;

  SELECT max_authorized_members INTO v_max_members
  FROM public.mandals
  WHERE id = p_mandal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal not found.';
  END IF;

  -- L3: Block inviting an email that already belongs to an active member of this Mandal
  IF EXISTS (
    SELECT 1
    FROM public.mandal_members mm
    JOIN auth.users u ON u.id = mm.user_id
    WHERE mm.mandal_id = p_mandal_id
      AND mm.is_active = true
      AND lower(u.email) = lower(btrim(p_email::text))
  ) THEN
    RAISE EXCEPTION 'This email already belongs to an active member of this Mandal.';
  END IF;

  -- Prevent duplicate token hashes that could cause accept_invitation() ambiguity
  IF EXISTS (
    SELECT 1 FROM public.mandal_invitations
    WHERE token_hash = p_token_hash
  ) THEN
    RAISE EXCEPTION 'Invitation token hash conflict; generate a fresh token.';
  END IF;

  -- Auto-revoke expired unused invitations for this recipient so uq_mandal_invitations_active_email
  -- allows legitimate replacement while preserving single-active-invite semantics.
  WITH superseded AS (
    UPDATE public.mandal_invitations
    SET revoked_at = now(), revoked_by = auth.uid()
    WHERE mandal_id = p_mandal_id
      AND lower(email::text) = lower(btrim(p_email::text))
      AND used = false
      AND revoked_at IS NULL
      AND expires_at <= now()
    RETURNING id
  )
  SELECT COALESCE(array_agg(id ORDER BY id), ARRAY[]::uuid[])
  INTO v_superseded_invite_ids
  FROM superseded;

  IF EXISTS (
    SELECT 1 FROM public.mandal_invitations
    WHERE mandal_id = p_mandal_id
      AND lower(email::text) = lower(btrim(p_email::text))
      AND used = false
      AND revoked_at IS NULL
      AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'An active pending invitation already exists for this email.';
  END IF;

  SELECT count(*) INTO v_active_members
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id AND is_active = true;

  -- Expired unused invitations (expires_at <= now()) do not consume 2-5 member capacity.
  SELECT count(*) INTO v_pending_invites
  FROM public.mandal_invitations
  WHERE mandal_id = p_mandal_id
    AND used = false
    AND revoked_at IS NULL
    AND expires_at > now();

  IF (v_active_members + v_pending_invites) >= v_max_members THEN
    RAISE EXCEPTION 'Authorized member capacity (%) reached including pending invitations.', v_max_members;
  END IF;

  INSERT INTO public.mandal_invitations (
    mandal_id,
    email,
    role,
    token_hash,
    expires_at,
    invited_by
  ) VALUES (
    p_mandal_id,
    p_email,
    'member',
    p_token_hash,
    p_expires_at,
    auth.uid()
  )
  RETURNING id INTO v_invite_id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, target_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    v_caller_email,
    btrim(p_email::text),
    'MEMBER_INVITED',
    jsonb_build_object(
      'invitation_id', v_invite_id,
      'expires_at', p_expires_at,
      'superseded_expired_invitation_ids', to_jsonb(COALESCE(v_superseded_invite_ids, ARRAY[]::uuid[]))
    )
  );

  RETURN v_invite_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invite_member_to_mandal(uuid, citext, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_member_to_mandal(uuid, citext, text, text, timestamptz) TO authenticated;

-- Safe preflight & database-level uniqueness enforcement for mandal_invitations.token_hash
-- (Migrations 01, 02, and 05 did not define a unique constraint or unique index on token_hash).
-- Never deletes or modifies historical invitation records automatically.
DO $$
DECLARE
  v_dup_token_groups integer := 0;
  v_dup_token_sample text := '';
  v_has_valid_token_unique boolean := false;
  v_named_con_oid oid;
  v_named_con_type "char";
  v_named_con_cols name[];
  v_named_idx_oid oid;
  v_named_idx_tbl oid;
  v_named_idx_unique boolean;
  v_named_idx_cols name[];
  v_named_idx_pred text;
BEGIN
  SELECT c.oid, c.contype,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum)
  INTO v_named_con_oid, v_named_con_type, v_named_con_cols
  FROM pg_constraint c
  WHERE c.conrelid = to_regclass('public.mandal_invitations')
    AND c.conname = 'uq_mandal_invitations_token_hash';

  IF v_named_con_oid IS NOT NULL AND (
    v_named_con_type <> 'u'
    OR v_named_con_cols IS DISTINCT FROM ARRAY['token_hash']::name[]
  ) THEN
    RAISE EXCEPTION 'Existing constraint uq_mandal_invitations_token_hash on public.mandal_invitations has unexpected definition (type=%).', v_named_con_type;
  END IF;

  SELECT i.indexrelid, i.indrelid, i.indisunique,
         (SELECT array_agg(a.attname ORDER BY u.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum),
         pg_get_expr(i.indpred, i.indrelid)
  INTO v_named_idx_oid, v_named_idx_tbl, v_named_idx_unique, v_named_idx_cols, v_named_idx_pred
  FROM pg_index i
  JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx_cls.relnamespace
  WHERE ns.nspname = 'public'
    AND idx_cls.relname = 'uq_mandal_invitations_token_hash';

  IF v_named_idx_oid IS NOT NULL AND (
    v_named_idx_tbl IS DISTINCT FROM to_regclass('public.mandal_invitations')
    OR v_named_idx_unique IS DISTINCT FROM true
    OR v_named_idx_cols IS DISTINCT FROM ARRAY['token_hash']::name[]
    OR v_named_idx_pred IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Existing index uq_mandal_invitations_token_hash has unexpected definition: %', pg_get_indexdef(v_named_idx_oid);
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_class tbl ON tbl.oid = i.indrelid
    JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
    WHERE ns.nspname = 'public'
      AND tbl.relname = 'mandal_invitations'
      AND i.indisunique = true
      AND i.indpred IS NULL
      AND i.indisvalid = true
      AND (
        SELECT array_agg(a.attname ORDER BY u.ord)
        FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS u(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = u.attnum
      ) = ARRAY['token_hash']::name[]
  ) INTO v_has_valid_token_unique;

  IF NOT v_has_valid_token_unique THEN
    SELECT count(*),
           COALESCE((
             SELECT string_agg(format('(token_hash_prefix=%s..., count=%s)', left(d.token_hash, 12), d.cnt), '; ')
             FROM (
               SELECT token_hash, count(*) AS cnt
               FROM public.mandal_invitations
               GROUP BY token_hash
               HAVING count(*) > 1
               ORDER BY count(*) DESC, token_hash ASC
               LIMIT 5
             ) d
           ), '')
    INTO v_dup_token_groups, v_dup_token_sample
    FROM (
      SELECT token_hash
      FROM public.mandal_invitations
      GROUP BY token_hash
      HAVING count(*) > 1
    ) all_dups;

    IF v_dup_token_groups > 0 THEN
      RAISE EXCEPTION 'Preflight failed: % duplicate token_hash group(s) detected in public.mandal_invitations before enforcing uniqueness. Reconcile duplicates manually without auto-deleting historical invitations. Sample: %',
        v_dup_token_groups, v_dup_token_sample;
    END IF;

    IF v_named_idx_oid IS NOT NULL AND v_named_con_oid IS NULL THEN
      RAISE EXCEPTION 'Index uq_mandal_invitations_token_hash already exists in an invalid state; inspect manually before migrating.';
    END IF;

    ALTER TABLE public.mandal_invitations
      ADD CONSTRAINT uq_mandal_invitations_token_hash UNIQUE (token_hash);
  END IF;
END $$;

-- ============================================================================
-- 4. L4: REQUESTER-ONLY WITHDRAWAL OF PENDING DUAL-ADMIN APPROVALS
-- ============================================================================

-- Strictly target and semantically verify the single-column `status` CHECK constraint
-- on public.admin_approvals (created inline in 02_security_hardening.sql) while preserving
-- `admin_approvals_action_type_check` and `chk_diff_approver`. Fails closed on any mismatch.
DO $$
DECLARE
  v_status_notnull boolean := false;
  v_match_count integer := 0;
  v_matched_names text := '';
  v_conname name;
  v_convalidated boolean := false;
  v_condef text;
  v_check_expr text;
  v_skeleton text;
  v_literals text[];
  v_probe_pending boolean;
  v_probe_approved boolean;
  v_probe_rejected boolean;
  v_probe_withdrawn boolean;
  v_probe_unknown boolean;
  v_probe_empty boolean;
  v_probe_lowercase boolean;
  v_has_action_type_check boolean := false;
  v_has_diff_approver boolean := false;
BEGIN
  SELECT a.attnotnull
  INTO v_status_notnull
  FROM pg_attribute a
  WHERE a.attrelid = to_regclass('public.admin_approvals')
    AND a.attname = 'status'
    AND NOT a.attisdropped;

  IF v_status_notnull IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Column public.admin_approvals.status must be NOT NULL before altering its CHECK constraint.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = to_regclass('public.admin_approvals')
      AND c.conname = 'admin_approvals_action_type_check'
      AND c.contype = 'c'
      AND c.convalidated = true
  ),
  EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = to_regclass('public.admin_approvals')
      AND c.conname = 'chk_diff_approver'
      AND c.contype = 'c'
      AND c.convalidated = true
  )
  INTO v_has_action_type_check, v_has_diff_approver;

  IF NOT v_has_action_type_check OR NOT v_has_diff_approver THEN
    RAISE EXCEPTION 'Expected unrelated constraints on public.admin_approvals (admin_approvals_action_type_check=%, chk_diff_approver=%) are missing or unvalidated.',
      v_has_action_type_check, v_has_diff_approver;
  END IF;

  SELECT count(*),
         COALESCE(string_agg(c.conname::text, ', ' ORDER BY c.conname), '')
  INTO v_match_count, v_matched_names
  FROM pg_constraint c
  JOIN pg_class tbl ON tbl.oid = c.conrelid
  JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
  WHERE ns.nspname = 'public'
    AND tbl.relname = 'admin_approvals'
    AND c.contype = 'c'
    AND array_length(c.conkey, 1) = 1
    AND (
      SELECT a.attname
      FROM pg_attribute a
      WHERE a.attrelid = tbl.oid
        AND a.attnum = c.conkey[1]
    ) = 'status';

  IF v_match_count = 0 THEN
    RAISE EXCEPTION 'Expected single-column status CHECK constraint on public.admin_approvals was not found; failing closed.';
  END IF;

  IF v_match_count > 1 THEN
    RAISE EXCEPTION 'Ambiguous single-column status CHECK constraints (%) found on public.admin_approvals (%); failing closed.',
      v_match_count, v_matched_names;
  END IF;

  SELECT c.conname, c.convalidated, pg_get_constraintdef(c.oid)
  INTO v_conname, v_convalidated, v_condef
  FROM pg_constraint c
  JOIN pg_class tbl ON tbl.oid = c.conrelid
  JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
  WHERE ns.nspname = 'public'
    AND tbl.relname = 'admin_approvals'
    AND c.contype = 'c'
    AND array_length(c.conkey, 1) = 1
    AND (
      SELECT a.attname
      FROM pg_attribute a
      WHERE a.attrelid = tbl.oid
        AND a.attnum = c.conkey[1]
    ) = 'status';

  IF v_convalidated IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Target status CHECK constraint % on public.admin_approvals is not validated; failing closed.', v_conname;
  END IF;

  -- Extract CHECK body and verify syntactic structure via strict allowlist
  v_check_expr := substring(v_condef FROM '^CHECK \((.*)\)$');
  IF v_check_expr IS NULL OR v_check_expr ~ '(--|/\*|;)' THEN
    RAISE EXCEPTION 'Unexpected syntax in status CHECK constraint % on public.admin_approvals: %', v_conname, v_condef;
  END IF;

  v_skeleton := regexp_replace(v_check_expr, '''[^'']*''', '''''', 'g');
  v_skeleton := regexp_replace(v_skeleton, '::(?:text|character varying|varchar|bpchar)', '', 'gi');
  v_skeleton := regexp_replace(v_skeleton, '\s+', ' ', 'g');
  IF v_skeleton !~ '^[\s()\[\],=''A-Za-z]+$'
     OR v_skeleton ~* '\m(NOT|IS|NULL|LIKE|ILIKE|SIMILAR|AND|CASE|SELECT|EXISTS)\M' THEN
    RAISE EXCEPTION 'Status CHECK constraint % contains unsupported or unsafe operators: %', v_conname, v_condef;
  END IF;

  SELECT array_agg(DISTINCT m[1] ORDER BY m[1])
  INTO v_literals
  FROM regexp_matches(v_check_expr, '''([^'']*)''', 'g') AS m;

  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _probe(status)', v_check_expr) INTO v_probe_pending USING 'PENDING';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _probe(status)', v_check_expr) INTO v_probe_approved USING 'APPROVED';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _probe(status)', v_check_expr) INTO v_probe_rejected USING 'REJECTED';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _probe(status)', v_check_expr) INTO v_probe_withdrawn USING 'WITHDRAWN';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _probe(status)', v_check_expr) INTO v_probe_unknown USING 'INVALID_STATUS_PROBE';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _probe(status)', v_check_expr) INTO v_probe_empty USING '';
  EXECUTE format('SELECT (%s) FROM (VALUES ($1::text)) AS _probe(status)', v_check_expr) INTO v_probe_lowercase USING 'pending';

  IF v_conname = 'chk_admin_approvals_status' THEN
    IF v_literals IS DISTINCT FROM ARRAY['APPROVED', 'PENDING', 'REJECTED', 'WITHDRAWN']::text[]
       OR v_probe_pending IS DISTINCT FROM true
       OR v_probe_approved IS DISTINCT FROM true
       OR v_probe_rejected IS DISTINCT FROM true
       OR v_probe_withdrawn IS DISTINCT FROM true
       OR v_probe_unknown IS DISTINCT FROM false
       OR v_probe_empty IS DISTINCT FROM false
       OR v_probe_lowercase IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Existing constraint chk_admin_approvals_status failed semantic verification: %', v_condef;
    END IF;
  ELSE
    IF v_literals IS DISTINCT FROM ARRAY['APPROVED', 'PENDING', 'REJECTED']::text[]
       OR v_probe_pending IS DISTINCT FROM true
       OR v_probe_approved IS DISTINCT FROM true
       OR v_probe_rejected IS DISTINCT FROM true
       OR v_probe_withdrawn IS DISTINCT FROM false
       OR v_probe_unknown IS DISTINCT FROM false
       OR v_probe_empty IS DISTINCT FROM false
       OR v_probe_lowercase IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Target status CHECK constraint % failed semantic verification (expected exact domain PENDING/APPROVED/REJECTED): %', v_conname, v_condef;
    END IF;

    EXECUTE format('ALTER TABLE public.admin_approvals DROP CONSTRAINT %I', v_conname);
    ALTER TABLE public.admin_approvals
      ADD CONSTRAINT chk_admin_approvals_status
      CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'));
  END IF;

  -- Post-check: confirm unrelated constraints remained intact
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = to_regclass('public.admin_approvals')
      AND c.conname = 'admin_approvals_action_type_check'
      AND c.contype = 'c'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = to_regclass('public.admin_approvals')
      AND c.conname = 'chk_diff_approver'
      AND c.contype = 'c'
  ) THEN
    RAISE EXCEPTION 'Post-check failed: unrelated constraint on public.admin_approvals was unexpectedly affected.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.withdraw_admin_approval(
  p_approval_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_app public.admin_approvals%ROWTYPE;
  v_caller_email text;
  v_target_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_app
  FROM public.admin_approvals
  WHERE id = p_approval_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approval request not found.';
  END IF;

  IF v_app.status IS DISTINCT FROM 'PENDING' THEN
    RAISE EXCEPTION 'Only pending approval requests may be withdrawn.';
  END IF;

  IF NOT public.is_current_admin(v_app.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may withdraw approval requests.';
  END IF;

  IF auth.uid() IS DISTINCT FROM v_app.requested_by THEN
    RAISE EXCEPTION 'Only the original requesting administrator may withdraw a pending approval request.';
  END IF;

  -- Keep approved_by = NULL (satisfies chk_diff_approver; no second admin approved)
  UPDATE public.admin_approvals
  SET status = 'WITHDRAWN',
      approved_by = NULL,
      rejection_reason = NULLIF(btrim(p_reason), ''),
      completed_at = now()
  WHERE id = v_app.id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM auth.users WHERE id = v_app.target_user_id;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    v_app.mandal_id,
    auth.uid(),
    v_app.target_user_id,
    v_caller_email,
    v_target_email,
    'ADMIN_APPROVAL_WITHDRAWN',
    jsonb_build_object('approval_id', v_app.id, 'action_type', v_app.action_type, 'reason', NULLIF(btrim(p_reason), ''))
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.withdraw_admin_approval(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_admin_approval(uuid, text) TO authenticated;

-- ============================================================================
-- 5. L5: AUTOMATIC ACTOR ATTRIBUTION ON PROGRAMS & DIRECTORY MEMBERS
-- ============================================================================

-- Execution-context behavior (SECURITY INVOKER with SET search_path = ''):
--   Because this trigger function is SECURITY INVOKER, `current_user` inside the trigger
--   evaluates to the actual active PostgreSQL role executing the INSERT/UPDATE (unlike
--   SECURITY DEFINER, where `current_user` always becomes the function owner such as `postgres`).
--   1. Authenticated callers (`auth.uid() IS NOT NULL`):
--        * Covers direct PostgREST table DML (`current_user = 'authenticated'`) as well as
--          authenticated calls routed through `SECURITY DEFINER` RPCs.
--        * INSERT: `created_by` and `updated_by` are unconditionally overwritten with `auth.uid()`
--          (ignoring any client-supplied attribution), and `updated_at` is set to `now()`.
--        * UPDATE: `mandal_id` cannot change; `created_by` cannot change under ANY circumstance
--          (including `NULL -> non-NULL`); `updated_by` is overwritten with `auth.uid()` and
--          `updated_at` is refreshed to `now()`.
--   2. Missing-sub / unauthenticated PostgREST & client roles (`auth.uid() IS NULL`):
--        * Rejected if `current_user IN ('anon', 'authenticated', 'authenticator')`.
--        * Also inspects `request.jwt.claim.role` / `request.jwt.claims ->> 'role'` and rejects
--          any non-`service_role` JWT role (or malformed `request.jwt.claims`), ensuring even a
--          `SECURITY DEFINER` wrapper called during a missing-sub PostgREST request fails closed.
--   3. Trusted `service_role` / DBA maintenance (`auth.uid() IS NULL`, privileged `current_user`
--      such as `'service_role'`, `'postgres'`, `'supabase_admin'`, and JWT role either
--      `'service_role'` or unset in direct SQL/migration sessions):
--        * INSERT: honors service/migration `created_by` (including `NULL` for system-seeded
--          rows) and sets `updated_by = COALESCE(NEW.updated_by, NEW.created_by)`.
--        * UPDATE: still enforces `mandal_id` immutability and preserves any existing non-NULL
--          `OLD.created_by`, while permitting controlled backfill of `OLD.created_by IS NULL`
--          and refreshing `updated_at` to `now()`.
CREATE OR REPLACE FUNCTION public.enforce_scoped_actor_attribution()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text;
  v_jwt_claims_raw text;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      NEW.created_by := auth.uid();
      NEW.updated_by := auth.uid();
      NEW.updated_at := now();
      RETURN NEW;
    END IF;

    IF NEW.mandal_id IS DISTINCT FROM OLD.mandal_id THEN
      RAISE EXCEPTION 'Mandal ownership cannot be transferred.';
    END IF;

    IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Creator attribution (created_by) cannot be altered by authenticated callers.';
    END IF;

    NEW.updated_by := auth.uid();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF current_user IN ('anon', 'authenticated', 'authenticator') THEN
    RAISE EXCEPTION 'Authenticated user context (auth.uid()) is required for % on %.', TG_OP, TG_TABLE_NAME;
  END IF;

  v_jwt_role := NULLIF(current_setting('request.jwt.claim.role', true), '');
  IF v_jwt_role IS NULL THEN
    v_jwt_claims_raw := NULLIF(btrim(COALESCE(current_setting('request.jwt.claims', true), '')), '');
    IF v_jwt_claims_raw IS NOT NULL THEN
      IF left(v_jwt_claims_raw, 1) <> '{' THEN
        RAISE EXCEPTION 'Malformed JWT claims context during unauthenticated % on %.', TG_OP, TG_TABLE_NAME;
      END IF;
      BEGIN
        v_jwt_role := NULLIF(v_jwt_claims_raw::jsonb ->> 'role', '');
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Malformed JWT claims context during unauthenticated % on %.', TG_OP, TG_TABLE_NAME;
      END;
    END IF;
  END IF;

  IF v_jwt_role IS NOT NULL AND v_jwt_role <> 'service_role' THEN
    RAISE EXCEPTION 'Authenticated user context (auth.uid()) is required for JWT role % on %.', v_jwt_role, TG_TABLE_NAME;
  END IF;

  -- Trusted service_role / DBA operation (auth.uid() IS NULL, privileged DB role,
  -- and either service_role JWT or direct non-JWT SQL session).
  IF TG_OP = 'INSERT' THEN
    NEW.updated_by := COALESCE(NEW.updated_by, NEW.created_by);
    NEW.updated_at := COALESCE(NEW.updated_at, now());
    RETURN NEW;
  END IF;

  IF NEW.mandal_id IS DISTINCT FROM OLD.mandal_id THEN
    RAISE EXCEPTION 'Mandal ownership cannot be transferred.';
  END IF;

  IF OLD.created_by IS NOT NULL AND NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Existing non-NULL creator attribution (created_by) cannot be altered.';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_programs_protect_ownership ON public.programs;
DROP TRIGGER IF EXISTS trg_programs_actor_attribution ON public.programs;
CREATE TRIGGER trg_programs_actor_attribution
BEFORE INSERT OR UPDATE ON public.programs
FOR EACH ROW
EXECUTE FUNCTION public.enforce_scoped_actor_attribution();

DROP TRIGGER IF EXISTS trg_directory_members_protect_ownership ON public.mandal_directory_members;
DROP TRIGGER IF EXISTS trg_directory_members_actor_attribution ON public.mandal_directory_members;
CREATE TRIGGER trg_directory_members_actor_attribution
BEFORE INSERT OR UPDATE ON public.mandal_directory_members
FOR EACH ROW
EXECUTE FUNCTION public.enforce_scoped_actor_attribution();

-- ============================================================================
-- 6. L2: REALTIME TOPIC FUNCTION GUARD & CANONICAL UUID REGEX
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'realtime' AND tablename = 'messages')
     AND to_regprocedure('realtime.topic()') IS NOT NULL THEN
    ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS realtime_broadcast_subscribe ON realtime.messages;
    CREATE POLICY realtime_broadcast_subscribe ON realtime.messages
      FOR SELECT TO authenticated
      USING (
        public.is_current_member(
          (SELECT substring(realtime.topic() FROM '^mandal:([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})$'))::uuid
        )
      );

    DROP POLICY IF EXISTS realtime_broadcast_publish ON realtime.messages;
    CREATE POLICY realtime_broadcast_publish ON realtime.messages
      FOR INSERT TO authenticated
      WITH CHECK (
        public.is_current_admin(
          (SELECT substring(realtime.topic() FROM '^mandal:([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})$'))::uuid
        )
      );
  END IF;
END $$;

-- ============================================================================
-- 7. DEFENSE-IN-DEPTH: REVOKE DIRECT anon EXECUTE ACROSS ALL NON-TRIGGER RPCS
-- ============================================================================
-- PostgreSQL/Supabase default privileges can grant EXECUTE on new functions to `anon`
-- independently of `PUBLIC`. Revoking from `PUBLIC, anon` across every non-trigger RPC
-- ensures `anon` has zero RPC execution access while preserving `authenticated` grants
-- and leaving trigger functions untouched.

REVOKE EXECUTE ON FUNCTION public.is_current_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_member(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_current_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_admin(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_member(uuid, uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_admin(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid, uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.bootstrap_mandal(text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bootstrap_mandal(text, text, text, integer) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.revoke_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_invitation(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_admin_invitations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_invitations() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.accept_invitation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_invitation(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.promote_initial_co_admin(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_initial_co_admin(uuid, uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.request_admin_promotion(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_admin_promotion(uuid, uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.approve_admin_promotion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_admin_promotion(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.request_admin_removal(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_admin_removal(uuid, uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.approve_admin_removal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_admin_removal(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.reject_admin_approval(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_admin_approval(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.set_mandal_member_status(uuid, uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_mandal_member_status(uuid, uuid, boolean, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.generate_receipt_number(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_receipt_number(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.create_mandal_transaction(uuid, text, date, text, text, numeric, text, text, uuid, text, text, text, boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_mandal_transaction(uuid, text, date, text, text, numeric, text, text, uuid, text, text, text, boolean, text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.submit_expense_for_approval(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_expense_for_approval(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.cancel_mandal_transaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_mandal_transaction(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_unclassified_legacy_transactions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unclassified_legacy_transactions(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.upsert_mandal_settings(uuid, text, text, text, text, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_mandal_settings(uuid, text, text, text, text, text, text, boolean, boolean) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.upsert_monthly_archive_metadata(uuid, text, jsonb, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_monthly_archive_metadata(uuid, text, jsonb, text, integer, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_mandal_financial_summary(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mandal_financial_summary(uuid, text) TO authenticated;

COMMIT;
