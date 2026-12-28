-- ============================================================================
-- DRAFT MIGRATION — DO NOT EXECUTE AUTOMATICALLY
-- Five-Department Accounting (Backward-Compatible, Additive, Transactional)
--
-- MANDATORY PRE-EXECUTION GATES:
--   1. Fresh verified staging database backup (roles, public, auth, storage).
--   2. Confirmed scratch restore verification.
--   3. Explicit owner approval before applying to staging or production.
--
-- SAFETY GUARANTEES:
--   * Zero DROP TABLE, zero TRUNCATE, zero deletion/overwrite of existing rows.
--   * Existing REGULAR / PROGRAM accounting continues unchanged.
--   * All SECURITY DEFINER functions lock SET search_path = ''.
--   * All RPCs revoke EXECUTE from PUBLIC, anon; trigger helpers revoke all.
-- ============================================================================

BEGIN;

-- 1. Nullable department column on public.transactions (backward-compatible)
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS department text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.transactions'::regclass
      AND conname = 'transactions_department_check'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_department_check CHECK (
        department IS NULL
        OR department IN ('PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transactions_mandal_department_date
  ON public.transactions (mandal_id, department, date DESC);

-- 2. Immutable Department Assignment Audit Table (old/new tracking)
CREATE TABLE IF NOT EXISTS public.transaction_department_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  old_department text,
  new_department text NOT NULL CHECK (
    new_department IN ('PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER')
  ),
  reason text,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tx_dept_audit_tx_changed_at
  ON public.transaction_department_audit (transaction_id, changed_at DESC);

CREATE INDEX IF NOT EXISTS idx_tx_dept_audit_mandal_changed_at
  ON public.transaction_department_audit (mandal_id, changed_at DESC);

ALTER TABLE public.transaction_department_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transaction_department_audit_select ON public.transaction_department_audit;
CREATE POLICY transaction_department_audit_select ON public.transaction_department_audit
  FOR SELECT TO authenticated
  USING (public.is_current_user_account_manager(mandal_id));

-- Append-only enforcement (no UPDATE or DELETE allowed)
CREATE OR REPLACE FUNCTION public.prevent_department_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Department audit records are immutable and cannot be modified or deleted.';
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_department_audit_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_transaction_department_audit_immutable ON public.transaction_department_audit;
CREATE TRIGGER trg_transaction_department_audit_immutable
  BEFORE UPDATE OR DELETE ON public.transaction_department_audit
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_department_audit_mutation();

REVOKE ALL ON TABLE public.transaction_department_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.transaction_department_audit TO authenticated;

-- 3. Guarded RPC to assign/reassign a transaction department with audit logging
CREATE OR REPLACE FUNCTION public.assign_transaction_department(
  p_transaction_id uuid,
  p_department text,
  p_reason text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_old public.transactions;
  v_new public.transactions;
  v_actor_email text;
  v_clean_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_department NOT IN ('PUJA', 'MAHAPRASAD', 'KARYAKRAM_UTSAV', 'HARIPATH', 'OTHER') THEN
    RAISE EXCEPTION 'Invalid department code: %', p_department;
  END IF;

  SELECT * INTO v_old
  FROM public.transactions
  WHERE id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF NOT public.is_current_user_account_manager(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active Admin or Co-Admin accounts can assign departments.';
  END IF;

  IF COALESCE(v_old.cancelled, false) THEN
    RAISE EXCEPTION 'Cannot change department on a cancelled transaction.';
  END IF;

  IF v_old.approval_status = 'REJECTED' THEN
    RAISE EXCEPTION 'Cannot change department on a rejected transaction.';
  END IF;

  IF v_old.department IS NOT DISTINCT FROM p_department THEN
    RETURN v_old;
  END IF;

  UPDATE public.transactions
  SET department = p_department,
      updated_at = now()
  WHERE id = v_old.id
  RETURNING * INTO v_new;

  INSERT INTO public.transaction_department_audit (
    mandal_id,
    transaction_id,
    old_department,
    new_department,
    reason,
    changed_by
  ) VALUES (
    v_old.mandal_id,
    v_old.id,
    v_old.department,
    p_department,
    v_clean_reason,
    v_actor_id
  );

  SELECT email INTO v_actor_email FROM auth.users WHERE id = v_actor_id;

  INSERT INTO public.admin_audit_log (
    mandal_id,
    actor_user_id,
    actor_email,
    action,
    details
  ) VALUES (
    v_old.mandal_id,
    v_actor_id,
    v_actor_email,
    'TRANSACTION_DEPARTMENT_ASSIGNED',
    jsonb_build_object(
      'transaction_id', v_old.id,
      'old_department', v_old.department,
      'new_department', p_department,
      'reason', v_clean_reason
    )
  );

  RETURN v_new;
END;
$function$;

REVOKE ALL ON FUNCTION public.assign_transaction_department(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_transaction_department(uuid, text, text) TO authenticated;

-- 4. Aggregate-only five-department financial summary RPC
CREATE OR REPLACE FUNCTION public.get_department_financial_summary(
  p_mandal_id uuid,
  p_month_start date DEFAULT NULL,
  p_next_month_start date DEFAULT NULL
)
RETURNS TABLE (
  department text,
  total_income numeric,
  total_expense numeric,
  balance numeric,
  active_count integer,
  pending_count integer,
  rejected_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_user_account_manager(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active Admin or Co-Admin accounts can view department summaries.';
  END IF;

  RETURN QUERY
  WITH dept_list(dept_code) AS (
    VALUES
      ('PUJA'),
      ('MAHAPRASAD'),
      ('KARYAKRAM_UTSAV'),
      ('HARIPATH'),
      ('OTHER')
  ),
  scoped AS (
    SELECT
      COALESCE(
        t.department,
        CASE
          WHEN t.scope = 'PROGRAM' THEN 'KARYAKRAM_UTSAV'
          WHEN t.category ILIKE '%हरिपाठ%' OR t.category ILIKE '%haripath%' THEN 'HARIPATH'
          WHEN t.category ILIKE '%पूजा%' OR t.category ILIKE '%puja%' THEN 'PUJA'
          WHEN t.category ILIKE '%प्रसाद%' OR t.category ILIKE '%भोजन%' OR t.category ILIKE '%prasad%' THEN 'MAHAPRASAD'
          WHEN t.category ILIKE '%कार्यक्रम%' OR t.category ILIKE '%उत्सव%' OR t.category ILIKE '%मंडप%' OR t.category ILIKE '%ध्वनी%' THEN 'KARYAKRAM_UTSAV'
          ELSE 'OTHER'
        END
      ) AS effective_dept,
      t.tx_type,
      t.amount,
      t.approval_status,
      COALESCE(t.cancelled, false) AS is_cancelled
    FROM public.transactions t
    WHERE t.mandal_id = p_mandal_id
      AND (p_month_start IS NULL OR t.date >= p_month_start)
      AND (p_next_month_start IS NULL OR t.date < p_next_month_start)
  )
  SELECT
    d.dept_code AS department,
    COALESCE(SUM(s.amount) FILTER (WHERE s.tx_type = 'INCOME' AND s.approval_status = 'APPROVED' AND NOT s.is_cancelled), 0)::numeric AS total_income,
    COALESCE(SUM(s.amount) FILTER (WHERE s.tx_type = 'EXPENSE' AND s.approval_status = 'APPROVED' AND NOT s.is_cancelled), 0)::numeric AS total_expense,
    (
      COALESCE(SUM(s.amount) FILTER (WHERE s.tx_type = 'INCOME' AND s.approval_status = 'APPROVED' AND NOT s.is_cancelled), 0)
      - COALESCE(SUM(s.amount) FILTER (WHERE s.tx_type = 'EXPENSE' AND s.approval_status = 'APPROVED' AND NOT s.is_cancelled), 0)
    )::numeric AS balance,
    COUNT(*) FILTER (WHERE s.approval_status = 'APPROVED' AND NOT s.is_cancelled)::int AS active_count,
    COUNT(*) FILTER (WHERE s.approval_status = 'PENDING' AND NOT s.is_cancelled)::int AS pending_count,
    COUNT(*) FILTER (WHERE s.approval_status = 'REJECTED' AND NOT s.is_cancelled)::int AS rejected_count
  FROM dept_list d
  LEFT JOIN scoped s ON s.effective_dept = d.dept_code
  GROUP BY d.dept_code
  ORDER BY CASE d.dept_code
    WHEN 'PUJA' THEN 1
    WHEN 'MAHAPRASAD' THEN 2
    WHEN 'KARYAKRAM_UTSAV' THEN 3
    WHEN 'HARIPATH' THEN 4
    ELSE 5
  END;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_department_financial_summary(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_department_financial_summary(uuid, date, date) TO authenticated;

COMMIT;
