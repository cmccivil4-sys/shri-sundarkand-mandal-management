-- Phase 1 Production role-security alignment.
-- Keep is_current_admin() Admin-only for privileged approval/promotion workflows.
-- Use is_current_user_account_manager() for Admin + Co-Admin management surfaces.
BEGIN;

-- Keep this predicate strict for operations reserved to the Main Admin.
CREATE OR REPLACE FUNCTION public.is_current_admin(p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_mandal IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.mandal_members
      WHERE user_id = auth.uid()
        AND mandal_id = p_mandal
        AND role = 'admin'
        AND is_active = true
    )
  END;
$function$;

-- Direct table reads must match the application role contract:
-- Admin/Co-Admin: management data; Member/User: Dashboard aggregate RPC only.
ALTER POLICY transactions_select ON public.transactions
  USING (public.is_current_user_account_manager(mandal_id));
ALTER POLICY programs_select ON public.programs
  USING (public.is_current_user_account_manager(mandal_id));
ALTER POLICY mandal_directory_members_select ON public.mandal_directory_members
  USING (public.is_current_user_account_manager(mandal_id));
ALTER POLICY mandal_directory_members_insert ON public.mandal_directory_members
  WITH CHECK (
    public.is_current_user_account_manager(mandal_id)
    AND (created_by IS NULL OR created_by = auth.uid())
  );
ALTER POLICY mandal_directory_members_update ON public.mandal_directory_members
  USING (public.is_current_user_account_manager(mandal_id))
  WITH CHECK (
    public.is_current_user_account_manager(mandal_id)
    AND (updated_by IS NULL OR updated_by = auth.uid())
  );
ALTER POLICY monthly_archives_select ON public.monthly_archives
  USING (public.is_current_user_account_manager(mandal_id));
ALTER POLICY mandal_settings_select ON public.mandal_settings
  USING (public.is_current_user_account_manager(mandal_id));
ALTER POLICY mandal_members_select ON public.mandal_members
  USING (
    user_id = (SELECT auth.uid())
    OR public.is_current_user_account_manager(mandal_id)
  );
ALTER POLICY mandals_select ON public.mandals
  USING (public.is_current_user_account_manager(id));
ALTER POLICY admin_audit_log_select ON public.admin_audit_log
  USING (
    mandal_id IS NOT NULL
    AND public.is_current_user_account_manager(mandal_id)
  );
ALTER POLICY "Admins read own Mandal backup manifests" ON public.mandal_backup_runs
  USING (public.is_current_user_account_manager(mandal_id));
ALTER POLICY "Admins create own Mandal backup manifests" ON public.mandal_backup_runs
  WITH CHECK (
    public.is_current_user_account_manager(mandal_id)
    AND created_by = (SELECT auth.uid())
    AND verified = true
    AND verified_at IS NOT NULL
  );
ALTER POLICY receipt_counters_select ON public.receipt_counters
  USING (public.is_current_user_account_manager(mandal_id));

-- Transaction RPCs must match the Admin + Co-Admin controls already shown by
-- the app. Strict Admin-only promotion/removal RPCs are intentionally untouched.
CREATE OR REPLACE FUNCTION public.cancel_mandal_transaction(p_transaction_id uuid, p_cancel_reason text)
 RETURNS transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_old public.transactions;
  v_new public.transactions;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_cancel_reason IS NULL OR length(btrim(p_cancel_reason)) = 0 THEN
    RAISE EXCEPTION 'Cancellation reason is mandatory.';
  END IF;

  SELECT * INTO v_old FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF NOT public.is_current_user_account_manager(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only Admins or Co-Admins may cancel transactions.';
  END IF;

  IF v_old.cancelled THEN
    RAISE EXCEPTION 'Transaction is already cancelled.';
  END IF;

  UPDATE public.transactions
  SET cancelled = true,
      cancel_reason = btrim(p_cancel_reason),
      cancelled_at = now(),
      cancelled_by = auth.uid(),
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
    'TRANSACTION_CANCELLED',
    jsonb_build_object(
      'transaction_id', v_old.id,
      'tx_type', v_old.tx_type,
      'amount', v_old.amount,
      'receipt_number', v_old.receipt_number,
      'cancel_reason', btrim(p_cancel_reason)
    )
  );

  RETURN v_new;
END;
$function$;

CREATE OR REPLACE FUNCTION public.classify_legacy_transaction(p_transaction_id uuid, p_tx_type text, p_reason text, p_payer text DEFAULT NULL::text, p_reference_number text DEFAULT NULL::text, p_vendor text DEFAULT NULL::text, p_voucher_number text DEFAULT NULL::text, p_document_ref text DEFAULT NULL::text)
 RETURNS transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  IF NOT public.is_current_user_account_manager(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active Admin or Co-Admins may classify legacy transactions.';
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
$function$;

CREATE OR REPLACE FUNCTION public.create_mandal_transaction(p_mandal_id uuid, p_tx_type text, p_date date, p_category text, p_description text, p_amount numeric, p_payment_mode text, p_scope text, p_program_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_payer text DEFAULT NULL::text, p_reference_number text DEFAULT NULL::text, p_receipt_required boolean DEFAULT false, p_vendor text DEFAULT NULL::text, p_voucher_number text DEFAULT NULL::text, p_document_ref text DEFAULT NULL::text)
 RETURNS transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_receipt_number text := NULL;
  v_tx public.transactions;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_user_account_manager(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only Admins or Co-Admins may record transactions.';
  END IF;

  IF p_tx_type IS NULL OR p_tx_type NOT IN ('INCOME', 'EXPENSE') THEN
    RAISE EXCEPTION 'Invalid tx_type: must be INCOME or EXPENSE.';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'Transaction date is required.';
  END IF;

  IF p_category IS NULL OR length(btrim(p_category)) = 0 THEN
    RAISE EXCEPTION 'Category is required.';
  END IF;

  IF p_description IS NULL OR length(btrim(p_description)) = 0 THEN
    RAISE EXCEPTION 'Description is required.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid transaction amount: must be strictly greater than zero.';
  END IF;

  IF p_payment_mode IS NULL OR p_payment_mode NOT IN ('CASH', 'BANK', 'UPI') THEN
    RAISE EXCEPTION 'Invalid payment_mode: must be CASH, BANK, or UPI.';
  END IF;

  IF p_scope IS NULL OR p_scope NOT IN ('REGULAR', 'PROGRAM') THEN
    RAISE EXCEPTION 'Invalid scope: must be REGULAR or PROGRAM.';
  END IF;

  IF p_scope = 'PROGRAM' THEN
    IF p_program_id IS NULL THEN
      RAISE EXCEPTION 'Program ID is required for PROGRAM scope transactions.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.programs
      WHERE id = p_program_id AND mandal_id = p_mandal_id
    ) THEN
      RAISE EXCEPTION 'Program does not belong to the specified Mandal.';
    END IF;
  ELSIF p_program_id IS NOT NULL THEN
    RAISE EXCEPTION 'Program ID must be null for REGULAR scope transactions.';
  END IF;

  IF p_tx_type = 'INCOME' AND COALESCE(p_receipt_required, false) THEN
    v_receipt_number := public.generate_receipt_number(p_mandal_id);
  END IF;

  INSERT INTO public.transactions (
    mandal_id,
    tx_type,
    date,
    category,
    description,
    amount,
    payment_mode,
    scope,
    program_id,
    notes,
    created_by,
    payer,
    reference_number,
    receipt_number,
    receipt_required,
    vendor,
    voucher_number,
    document_ref,
    approval_status,
    approved_by,
    approved_at
  ) VALUES (
    p_mandal_id,
    p_tx_type,
    p_date,
    btrim(p_category),
    btrim(p_description),
    p_amount,
    p_payment_mode,
    p_scope,
    p_program_id,
    NULLIF(btrim(p_notes), ''),
    auth.uid(),
    CASE WHEN p_tx_type = 'INCOME' THEN NULLIF(btrim(p_payer), '') ELSE NULL END,
    CASE WHEN p_tx_type = 'INCOME' THEN NULLIF(btrim(p_reference_number), '') ELSE NULL END,
    v_receipt_number,
    CASE WHEN p_tx_type = 'INCOME' THEN COALESCE(p_receipt_required, false) ELSE false END,
    CASE WHEN p_tx_type = 'EXPENSE' THEN NULLIF(btrim(p_vendor), '') ELSE NULL END,
    CASE WHEN p_tx_type = 'EXPENSE' THEN NULLIF(btrim(p_voucher_number), '') ELSE NULL END,
    CASE WHEN p_tx_type = 'EXPENSE' THEN NULLIF(btrim(p_document_ref), '') ELSE NULL END,
    'APPROVED',
    auth.uid(),
    now()
  )
  RETURNING * INTO v_tx;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    v_caller_email,
    'TRANSACTION_CREATED',
    jsonb_build_object(
      'transaction_id', v_tx.id,
      'tx_type', v_tx.tx_type,
      'amount', v_tx.amount,
      'scope', v_tx.scope,
      'receipt_number', v_tx.receipt_number
    )
  );

  RETURN v_tx;
END;
$function$;

CREATE OR REPLACE FUNCTION public.edit_mandal_transaction(p_transaction_id uuid, p_date date, p_category text, p_description text, p_amount numeric, p_payment_mode text, p_scope text, p_program_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_payer text DEFAULT NULL::text, p_reference_number text DEFAULT NULL::text, p_vendor text DEFAULT NULL::text, p_voucher_number text DEFAULT NULL::text, p_document_ref text DEFAULT NULL::text)
 RETURNS transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  IF NOT public.is_current_user_account_manager(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only Admins or Co-Admins may edit transactions.';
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
$function$;

CREATE OR REPLACE FUNCTION public.generate_receipt_number(p_mandal uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_counter bigint;
  v_num_str text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_user_account_manager(p_mandal) THEN
    RAISE EXCEPTION 'Access denied: caller is not an active Admin or Co-Admin of this mandal.';
  END IF;

  INSERT INTO public.receipt_counters (mandal_id, next_counter)
  VALUES (p_mandal, 2)
  ON CONFLICT (mandal_id)
  DO UPDATE SET next_counter = public.receipt_counters.next_counter + 1
  RETURNING (public.receipt_counters.next_counter - 1) INTO v_counter;

  v_num_str := v_counter::text;

  RETURN 'REC-' ||
    CASE
      WHEN length(v_num_str) < 4 THEN lpad(v_num_str, 4, '0')
      ELSE v_num_str
    END;
END;
$function$;

-- Fail this migration if the least-privilege contract is not installed.
DO $phase1_check$
DECLARE
  v_admin_helper text := pg_get_functiondef('public.is_current_admin(uuid)'::regprocedure);
  v_manager_helper text := pg_get_functiondef('public.is_current_user_account_manager(uuid)'::regprocedure);
  v_policy text;
BEGIN
  IF v_admin_helper NOT ILIKE '%role = ''admin''%' THEN
    RAISE EXCEPTION 'is_current_admin must remain Admin-only';
  END IF;
  IF v_manager_helper NOT ILIKE '%role IN (''admin'', ''sub_admin'')%' THEN
    RAISE EXCEPTION 'Admin/Co-Admin account-manager helper is not configured as expected';
  END IF;

  FOREACH v_policy IN ARRAY ARRAY[
    'transactions_select',
    'programs_select',
    'mandal_directory_members_select',
    'monthly_archives_select',
    'mandal_settings_select',
    'mandal_members_select',
    'mandals_select',
    'admin_audit_log_select',
    'receipt_counters_select'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND policyname = v_policy
        AND qual ILIKE '%is_current_user_account_manager%'
    ) THEN
      RAISE EXCEPTION 'Role security policy % is missing or incorrect', v_policy;
    END IF;
  END LOOP;

  IF has_function_privilege('anon', 'public.get_dashboard_overview()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute the Dashboard aggregate RPC';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.get_dashboard_overview()', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must retain Dashboard aggregate RPC access';
  END IF;
END;
$phase1_check$;

COMMIT;
