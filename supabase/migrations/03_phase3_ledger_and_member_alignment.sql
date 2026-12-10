-- 03_phase3_ledger_and_member_alignment.sql – Phase 3 Schema, Constraints, & Audit Hardening
-- Project: Shri Sundarkand Mandal Hisab Vyavasthapan
-- Prerequisites: Run after 01_initial_schema.sql and 02_security_hardening.sql.
-- SAFETY NOTICE:
--   * Strictly forward-only, transactional, idempotent, and contains NO DROP TABLE or TRUNCATE statements.
--   * Preserves all existing historical rows without destructive overwrites.
--   * Do NOT execute directly without explicit authorization and backup.

BEGIN;

-- 1. Extension & Base Foreign Key Corrections
CREATE EXTENSION IF NOT EXISTS citext;

ALTER TABLE public.transactions
  ALTER COLUMN created_by DROP NOT NULL;

-- 2. Mandals Metadata & Authorized Member Capacity (2-5 authorized users)
ALTER TABLE public.mandals
  ADD COLUMN IF NOT EXISTS registration_number text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS max_authorized_members integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS bootstrap_completed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_mandals_max_authorized_members'
      AND conrelid = 'public.mandals'::regclass
  ) THEN
    ALTER TABLE public.mandals
      ADD CONSTRAINT chk_mandals_max_authorized_members
      CHECK (max_authorized_members BETWEEN 2 AND 5);
  END IF;
END $$;

-- 3. Mandal Members Lifecycle Support (Soft Deactivation Without Breaking History)
ALTER TABLE public.mandal_members
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deactivation_reason text;

CREATE INDEX IF NOT EXISTS idx_mandal_members_active_lookup
  ON public.mandal_members (user_id, mandal_id)
  WHERE is_active = true;

-- 4. Programs Uniqueness & Same-Mandal Composite Key for Cross-Mandal FK Isolation
ALTER TABLE public.programs
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_programs_mandal_id_id'
      AND conrelid = 'public.programs'::regclass
  ) THEN
    ALTER TABLE public.programs
      ADD CONSTRAINT uq_programs_mandal_id_id UNIQUE (mandal_id, id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_programs_mandal_name_date'
      AND conrelid = 'public.programs'::regclass
  ) THEN
    ALTER TABLE public.programs
      ADD CONSTRAINT uq_programs_mandal_name_date UNIQUE (mandal_id, name, date);
  END IF;
END $$;

-- 5. Transactions Alignment (INCOME/EXPENSE, Expense Approval Workflow, Cross-Mandal Isolation)
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS tx_type text,
  ADD COLUMN IF NOT EXISTS payer text,
  ADD COLUMN IF NOT EXISTS reference_number text,
  ADD COLUMN IF NOT EXISTS vendor text,
  ADD COLUMN IF NOT EXISTS voucher_number text,
  ADD COLUMN IF NOT EXISTS document_ref text,
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS approval_notes text,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_tx_type'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_tx_type CHECK (tx_type IN ('INCOME', 'EXPENSE'));
  END IF;

  -- Enforce NOT NULL automatically on fresh/clean databases while preserving any uncategorized legacy rows
  IF NOT EXISTS (SELECT 1 FROM public.transactions WHERE tx_type IS NULL) THEN
    ALTER TABLE public.transactions ALTER COLUMN tx_type SET NOT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_approval_status'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_approval_status
      CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_income_approved'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_income_approved
      CHECK (tx_type IS DISTINCT FROM 'INCOME' OR approval_status = 'APPROVED');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_expense_no_receipt'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_expense_no_receipt
      CHECK (tx_type IS DISTINCT FROM 'EXPENSE' OR receipt_number IS NULL);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transactions_cancel_reason'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_cancel_reason
      CHECK (NOT cancelled OR (cancel_reason IS NOT NULL AND length(btrim(cancel_reason)) > 0)) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_transactions_mandal_program'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT fk_transactions_mandal_program
      FOREIGN KEY (mandal_id, program_id)
      REFERENCES public.programs (mandal_id, id)
      ON DELETE RESTRICT NOT VALID;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_mandal_receipt_number
  ON public.transactions (mandal_id, receipt_number)
  WHERE receipt_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_mandal_type_status
  ON public.transactions (mandal_id, tx_type, approval_status, cancelled);

-- 6. Invitations Metadata & Partial Uniqueness (Allow Re-inviting After Expiry/Revocation)
ALTER TABLE public.mandal_invitations
  ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS used_at timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.mandal_invitations
  DROP CONSTRAINT IF EXISTS mandal_invitations_mandal_id_email_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_mandal_invitations_active_email
  ON public.mandal_invitations (mandal_id, email)
  WHERE used = false AND revoked_at IS NULL;

-- 7. Dual-Admin Approvals Rejection Tracking
ALTER TABLE public.admin_approvals
  ADD COLUMN IF NOT EXISTS rejection_reason text;

-- 8. Mandal Settings Table (Aligns with Frontend MandalSettings)
CREATE TABLE IF NOT EXISTS public.mandal_settings (
  mandal_id uuid PRIMARY KEY REFERENCES public.mandals(id) ON DELETE CASCADE,
  mandal_name text NOT NULL DEFAULT 'श्री सुंदरकांड मंडळ',
  registration_number text,
  address text,
  currency_symbol text NOT NULL DEFAULT '₹',
  default_payment_mode text NOT NULL DEFAULT 'CASH' CHECK (default_payment_mode IN ('CASH', 'BANK', 'UPI')),
  default_scope text NOT NULL DEFAULT 'REGULAR' CHECK (default_scope IN ('REGULAR', 'PROGRAM')),
  show_cancelled_in_reports boolean NOT NULL DEFAULT true,
  include_payment_breakdown_in_export boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mandal_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandal_settings FROM anon, public;
GRANT SELECT ON public.mandal_settings TO authenticated;

-- 9. Mandal Member Directory Table (Non-Auth Directory Records, Separate from mandal_members)
CREATE TABLE IF NOT EXISTS public.mandal_directory_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  name text NOT NULL,
  designation text NOT NULL DEFAULT 'सदस्य',
  phone text,
  email citext,
  address text,
  joined_date date,
  active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mandal_directory_members_mandal
  ON public.mandal_directory_members (mandal_id, active, name);

ALTER TABLE public.mandal_directory_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandal_directory_members FROM anon, public;
GRANT SELECT, INSERT, UPDATE ON public.mandal_directory_members TO authenticated;

-- 10. Monthly Archives Backup & Checksum Compatibility
ALTER TABLE public.monthly_archives
  ADD COLUMN IF NOT EXISTS checksum text,
  ADD COLUMN IF NOT EXISTS transaction_count integer,
  ADD COLUMN IF NOT EXISTS archive_version text NOT NULL DEFAULT '1.0.0',
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_monthly_archives_tx_count'
      AND conrelid = 'public.monthly_archives'::regclass
  ) THEN
    ALTER TABLE public.monthly_archives
      ADD CONSTRAINT chk_monthly_archives_tx_count
      CHECK (transaction_count IS NULL OR transaction_count >= 0);
  END IF;
END $$;

-- 11. Append-Only Audit Log Enforcement Trigger
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Audit log records are strictly append-only and cannot be updated or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_log_immutable ON public.admin_audit_log;
CREATE TRIGGER trg_admin_audit_log_immutable
BEFORE UPDATE OR DELETE ON public.admin_audit_log
FOR EACH ROW
EXECUTE FUNCTION public.prevent_audit_log_mutation();

COMMIT;
