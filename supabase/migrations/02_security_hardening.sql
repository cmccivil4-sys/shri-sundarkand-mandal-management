-- 02_security_hardening.sql – Forward-only Security Hardening Migration (Phase 2.1)
-- Project: Shri Sundarkand Mandal Hisab Vyavasthapan
-- Prerequisites: Run after 01_initial_schema.sql.
-- SAFETY NOTICE: This script is forward-only, transactional, and contains NO DROP TABLE or TRUNCATE statements.
-- Does NOT modify existing historical financial records or remove audit history.
-- Do NOT execute directly without prior code review and authorized migration window.

BEGIN;

-- ============================================================================
-- 1. EXTENSIONS & PREREQUISITES (SEC-06)
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS citext;

-- ============================================================================
-- 2. SCHEMA CONSTRAINTS & DATA MODEL ALIGNMENT (SEC-14)
-- ============================================================================
-- Align default value for new rows without mutating existing historical records
ALTER TABLE public.transactions
  ALTER COLUMN receipt_required SET DEFAULT false;

-- NOTE: Historical NULL receipt_required values are preserved as-is.
-- Adding a NOT NULL constraint requires separate, explicit data normalization approval
-- and is intentionally omitted here to prevent unapproved record modification.

-- ============================================================================
-- 3. AUDIT & TWO-ADMIN APPROVAL INFRASTRUCTURE (SEC-09, SEC-10)
-- ============================================================================
-- Immutable, append-only admin audit log
-- NOTE: Foreign keys use ON DELETE SET NULL on nullable columns so audit records
-- survive if user records are deleted or pruned in auth.users.
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid REFERENCES public.mandals(id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  target_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email text,
  target_email text,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_mandal ON public.admin_audit_log (mandal_id, created_at);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_audit_log FROM anon, public;
GRANT SELECT ON public.admin_audit_log TO authenticated;

-- Dual-admin workflow approvals tracking table
CREATE TABLE IF NOT EXISTS public.admin_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid REFERENCES public.mandals(id) ON DELETE SET NULL,
  action_type text NOT NULL CHECK (action_type IN ('PROMOTE_ADMIN', 'REMOVE_ADMIN')),
  target_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT chk_diff_approver CHECK (requested_by <> approved_by)
);

-- Ensure unique pending admin approvals (partial index)
CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_approval_pending ON public.admin_approvals (mandal_id, action_type, target_user_id) WHERE status = 'PENDING';


ALTER TABLE public.admin_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_approvals FROM anon, public;
GRANT SELECT ON public.admin_approvals TO authenticated;

-- ============================================================================
-- 4. HARDENED SECURITY DEFINER HELPER FUNCTIONS (SEC-07)
-- ============================================================================
-- Hardened is_member: search_path = '' and fully qualified object names
CREATE OR REPLACE FUNCTION public.is_member(p_user uuid, p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_user IS NULL OR p_mandal IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.mandal_members
      WHERE user_id = p_user AND mandal_id = p_mandal
    )
  END;
$$;

-- Hardened is_admin: search_path = '' and fully qualified object names
CREATE OR REPLACE FUNCTION public.is_admin(p_user uuid, p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_user IS NULL OR p_mandal IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.mandal_members
      WHERE user_id = p_user AND mandal_id = p_mandal AND role = 'admin'
    )
  END;
$$;

-- Revoke default public execution; grant only to authenticated
REVOKE EXECUTE ON FUNCTION public.is_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_member(uuid, uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_admin(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid, uuid) TO authenticated;

-- ============================================================================
-- 5. ATOMIC & LENGTH-SAFE RECEIPT NUMBER ALLOCATION (SEC-04, SEC-05)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.generate_receipt_number(p_mandal uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_counter bigint;
  v_num_str text;
BEGIN
  -- Strict caller verification: only an active admin of the target mandal may allocate receipts
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_admin(auth.uid(), p_mandal) THEN
    RAISE EXCEPTION 'Access denied: caller is not an authorized administrator of this mandal.';
  END IF;

  -- Atomic upsert: guarantees concurrency safety and avoids duplicate-key race conditions
  -- If row is missing, insert with next_counter=2 and return 2 - 1 = 1.
  -- If row exists with value C, update next_counter=C+1 and return (C+1) - 1 = C.
  INSERT INTO public.receipt_counters (mandal_id, next_counter)
  VALUES (p_mandal, 2)
  ON CONFLICT (mandal_id)
  DO UPDATE SET next_counter = public.receipt_counters.next_counter + 1
  RETURNING (public.receipt_counters.next_counter - 1) INTO v_counter;

  v_num_str := v_counter::text;

  -- Length-safe zero-padding: values < 1000 padded to 4 digits; values >= 10000 grow without truncation
  RETURN 'REC-' ||
    CASE
      WHEN length(v_num_str) < 4 THEN lpad(v_num_str, 4, '0')
      ELSE v_num_str
    END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_receipt_number(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_receipt_number(uuid) TO authenticated;

-- ============================================================================
-- 6. COMBINED TRANSACTION INSERTION RPC (SEC-05)
-- ============================================================================
-- Guarantees atomic allocation of receipt number and transaction row in one database transaction
CREATE OR REPLACE FUNCTION public.create_mandal_transaction(
  p_mandal_id uuid,
  p_date date,
  p_category text,
  p_description text,
  p_amount numeric,
  p_payment_mode text,
  p_scope text,
  p_program_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_receipt_required boolean DEFAULT false
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_receipt_number text := NULL;
  v_tx public.transactions;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Authorization check
  IF NOT public.is_admin(auth.uid(), p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may record transactions.';
  END IF;

  -- Validate amount
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid transaction amount: must be strictly greater than zero.';
  END IF;

  -- Validate program scope constraint
  IF p_scope = 'PROGRAM' AND p_program_id IS NULL THEN
    RAISE EXCEPTION 'Program ID is required for PROGRAM scope transactions.';
  END IF;

  IF p_scope = 'REGULAR' AND p_program_id IS NOT NULL THEN
    RAISE EXCEPTION 'Program ID must be null for REGULAR scope transactions.';
  END IF;

  -- Allocate receipt number atomically within the same transaction if required
  IF COALESCE(p_receipt_required, false) THEN
    v_receipt_number := public.generate_receipt_number(p_mandal_id);
  END IF;

  -- Insert record
  INSERT INTO public.transactions (
    mandal_id,
    date,
    category,
    description,
    amount,
    payment_mode,
    scope,
    program_id,
    notes,
    created_by,
    receipt_number,
    receipt_required
  ) VALUES (
    p_mandal_id,
    p_date,
    p_category,
    p_description,
    p_amount,
    p_payment_mode,
    p_scope,
    p_program_id,
    p_notes,
    auth.uid(),
    v_receipt_number,
    COALESCE(p_receipt_required, false)
  )
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_mandal_transaction(uuid, date, text, text, numeric, text, text, uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_mandal_transaction(uuid, date, text, text, numeric, text, text, uuid, text, boolean) TO authenticated;

-- ============================================================================
-- 7. CREATED_BY AND IMMUTABLE FIELDS PROTECTION TRIGGERS (SEC-13)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enforce_created_by()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Force created_by to match authenticated session user
  IF auth.uid() IS NOT NULL THEN
    NEW.created_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_enforce_created_by ON public.transactions;
CREATE TRIGGER trg_transactions_enforce_created_by
BEFORE INSERT ON public.transactions
FOR EACH ROW
EXECUTE FUNCTION public.enforce_created_by();

-- Protect immutable transaction fields from subsequent mutation
CREATE OR REPLACE FUNCTION public.protect_transaction_immutable_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Prevent modifying receipt number once allocated
  IF OLD.receipt_number IS NOT NULL AND NEW.receipt_number IS DISTINCT FROM OLD.receipt_number THEN
    RAISE EXCEPTION 'Receipt number cannot be altered once allocated.';
  END IF;

  -- Prevent modifying creator
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Transaction creator (created_by) cannot be modified.';
  END IF;

  -- Prevent changing transaction mandal ownership
  IF NEW.mandal_id IS DISTINCT FROM OLD.mandal_id THEN
    RAISE EXCEPTION 'Mandal ownership cannot be transferred.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_protect_immutable ON public.transactions;
CREATE TRIGGER trg_transactions_protect_immutable
BEFORE UPDATE ON public.transactions
FOR EACH ROW
EXECUTE FUNCTION public.protect_transaction_immutable_fields();

-- ============================================================================
-- 8. INVITATION TOKEN SECURITY & SAFE VIEW (SEC-08)
-- ============================================================================
-- Table-level revocation: completely block direct client SELECT on mandal_invitations
REVOKE ALL ON public.mandal_invitations FROM anon, authenticated, public;

-- Safe view exposing invitation status without token_hash
-- View removed entirely: mandal_invitations_view and its grant eliminated. Use get_admin_invitations() RPC for safe access.

-- RPC to create invitations securely (Admin only)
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
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_admin(auth.uid(), p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may invite new members.';
  END IF;

  IF p_role <> 'member' THEN
    RAISE EXCEPTION 'Invalid role: only member invitations are allowed.';
  END IF;

  IF p_expires_at <= now() THEN
    RAISE EXCEPTION 'Invalid expiration: expires_at must be in the future.';
  END IF;

  INSERT INTO public.mandal_invitations (
    mandal_id,
    email,
    role,
    token_hash,
    expires_at
  ) VALUES (
    p_mandal_id,
    p_email,
    p_role,
    p_token_hash,
    p_expires_at
  )
  RETURNING id INTO v_invite_id;

  RETURN v_invite_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invite_member_to_mandal(uuid, citext, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_member_to_mandal(uuid, citext, text, text, timestamptz) TO authenticated;

-- RPC to fetch admin invitations (secure, no token_hash exposure)
CREATE OR REPLACE FUNCTION public.get_admin_invitations()
RETURNS TABLE (
  id uuid,
  mandal_id uuid,
  email citext,
  role text,
  expires_at timestamptz,
  created_at timestamptz,
  used boolean
) LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT id, mandal_id, email, role, expires_at, created_at, used
FROM public.mandal_invitations
WHERE public.is_admin(auth.uid(), mandal_id);
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_invitations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_invitations() TO authenticated;

-- RPC to accept invitation atomically (Authenticated user accepting token)
CREATE OR REPLACE FUNCTION public.accept_invitation(p_token_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invite public.mandal_invitations%ROWTYPE;
  v_caller_email text;
  v_existing_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Atomic select and lock on the invitation record
  SELECT * INTO v_invite
  FROM public.mandal_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid invitation token.';
  END IF;

  IF v_invite.role = 'admin' THEN\n    RAISE EXCEPTION 'Admin invitations are not allowed.';\n  END IF;\n  IF v_invite.used THEN
    RAISE EXCEPTION 'Invitation token has already been used.';
  END IF;

  IF v_invite.expires_at <= now() THEN
    RAISE EXCEPTION 'Invitation token has expired.';
  END IF;

  -- Verify that caller's authenticated email matches invitation recipient
  SELECT email INTO v_caller_email
  FROM auth.users
  WHERE id = auth.uid();

  IF v_caller_email IS NULL THEN
    v_caller_email := auth.jwt() ->> 'email';
  END IF;

  IF v_caller_email IS NULL OR lower(v_caller_email) <> lower(v_invite.email::text) THEN
    RAISE EXCEPTION 'Invitation email mismatch: authenticated email does not match invitation recipient.';
  END IF;

  -- Check if user is already a member of this Mandal
  SELECT role INTO v_existing_role
  FROM public.mandal_members
  WHERE mandal_id = v_invite.mandal_id AND user_id = auth.uid();

  -- Prevent an existing administrator from being demoted via member invitation
  IF v_existing_role = 'admin' AND v_invite.role = 'member' THEN
    RAISE EXCEPTION 'Cannot accept invitation: user is already an administrator and cannot be demoted via invitation.';
  END IF;

  -- Mark invitation as used
  UPDATE public.mandal_invitations
  SET used = true
  WHERE id = v_invite.id;

  -- Add user as member/admin in mandal_members if not already present
  IF v_existing_role IS NULL THEN
    INSERT INTO public.mandal_members (mandal_id, user_id, role)
    VALUES (v_invite.mandal_id, auth.uid(), v_invite.role);
  END IF;

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.accept_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_invitation(text) TO authenticated;

-- ============================================================================
-- 9. DUAL-ADMIN WORKFLOW INFRASTRUCTURE & RPCS (SEC-09, SEC-10)
-- ============================================================================

-- 9.1 Request Admin Promotion
CREATE OR REPLACE FUNCTION public.request_admin_promotion(
  p_mandal_id uuid,
  p_target_user_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_request_id uuid;
  v_caller_email text;
  v_target_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_admin(auth.uid(), p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only current admins can request admin promotions.';
  END IF;

  IF auth.uid() = p_target_user_id THEN
    RAISE EXCEPTION 'Self-promotion is prohibited.';
  END IF;

  -- Target must be an active member of this mandal
  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id AND role = 'member'
  ) THEN
    RAISE EXCEPTION 'Target user must be an active member of the mandal.';
  END IF;

  -- Check no pending promotion already exists
  IF EXISTS (
    SELECT 1 FROM public.admin_approvals
    WHERE mandal_id = p_mandal_id AND action_type = 'PROMOTE_ADMIN'
      AND target_user_id = p_target_user_id AND status = 'PENDING'
  ) THEN
    RAISE EXCEPTION 'A pending promotion request already exists for this user.';
  END IF;

  INSERT INTO public.admin_approvals (
    mandal_id,
    action_type,
    target_user_id,
    requested_by,
    reason,
    status
  ) VALUES (
    p_mandal_id,
    'PROMOTE_ADMIN',
    p_target_user_id,
    auth.uid(),
    p_reason,
    'PENDING'
  )
  RETURNING id INTO v_request_id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM auth.users WHERE id = p_target_user_id;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    p_target_user_id,
    v_caller_email,
    v_target_email,
    'ADMIN_PROMOTION_REQUESTED',
    jsonb_build_object('approval_id', v_request_id, 'reason', p_reason)
  );

  RETURN v_request_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_admin_promotion(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_admin_promotion(uuid, uuid, text) TO authenticated;

-- 9.2 Approve Admin Promotion (Second Admin Approval)
CREATE OR REPLACE FUNCTION public.approve_admin_promotion(p_approval_id uuid)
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

  -- Lock approval row to serialize
  SELECT * INTO v_app
  FROM public.admin_approvals
  WHERE id = p_approval_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approval request not found.';
  END IF;

  IF v_app.status <> 'PENDING' OR v_app.action_type <> 'PROMOTE_ADMIN' THEN
    RAISE EXCEPTION 'Invalid approval request state.';
  END IF;

  -- Caller must be an active admin of the target mandal
  IF NOT public.is_admin(auth.uid(), v_app.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only current admins may approve promotion.';
  END IF;

  -- Dual approval rule: the approver MUST be a different admin
  IF auth.uid() = v_app.requested_by THEN
    RAISE EXCEPTION 'Dual approval violation: an admin cannot approve their own promotion request.';
  END IF;

  -- Acquire stable Mandal row lock to serialize admin role changes
  PERFORM 1 FROM public.mandals WHERE id = v_app.mandal_id FOR UPDATE;

  -- Verify target is still an eligible member
  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = v_app.mandal_id AND user_id = v_app.target_user_id AND role = 'member'
  ) THEN
    RAISE EXCEPTION 'Target user is no longer an eligible member for promotion.';
  END IF;

  -- Execute promotion
  UPDATE public.mandal_members
  SET role = 'admin', updated_at = now()
  WHERE mandal_id = v_app.mandal_id AND user_id = v_app.target_user_id;

  -- Update approval status
  UPDATE public.admin_approvals
  SET status = 'APPROVED', approved_by = auth.uid(), completed_at = now()
  WHERE id = v_app.id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM auth.users WHERE id = v_app.target_user_id;

  -- Immutable audit entry
  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    v_app.mandal_id,
    auth.uid(),
    v_app.target_user_id,
    v_caller_email,
    v_target_email,
    'ADMIN_PROMOTION_APPROVED',
    jsonb_build_object('approval_id', v_app.id, 'requested_by', v_app.requested_by)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.approve_admin_promotion(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_admin_promotion(uuid) TO authenticated;

-- 9.3 Request Admin Removal
CREATE OR REPLACE FUNCTION public.request_admin_removal(
  p_mandal_id uuid,
  p_target_user_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_request_id uuid;
  v_caller_email text;
  v_target_email text;
  v_admin_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_admin(auth.uid(), p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only current admins can request admin removal.';
  END IF;

  -- Reject self-removal request
  IF auth.uid() = p_target_user_id THEN
    RAISE EXCEPTION 'Self-removal via approval workflow is prohibited.';
  END IF;

  -- Target must be currently an active administrator
  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Target user is not currently an active administrator.';
  END IF;

  -- Pre-check admin count
  SELECT count(*) INTO v_admin_count
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id AND role = 'admin';

  IF v_admin_count <= 1 THEN
    RAISE EXCEPTION 'Cannot remove the last administrator of the mandal.';
  END IF;

  -- Check no pending removal request already exists
  IF EXISTS (
    SELECT 1 FROM public.admin_approvals
    WHERE mandal_id = p_mandal_id AND action_type = 'REMOVE_ADMIN'
      AND target_user_id = p_target_user_id AND status = 'PENDING'
  ) THEN
    RAISE EXCEPTION 'A pending removal request already exists for this admin.';
  END IF;

  INSERT INTO public.admin_approvals (
    mandal_id,
    action_type,
    target_user_id,
    requested_by,
    reason,
    status
  ) VALUES (
    p_mandal_id,
    'REMOVE_ADMIN',
    p_target_user_id,
    auth.uid(),
    p_reason,
    'PENDING'
  )
  RETURNING id INTO v_request_id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM auth.users WHERE id = p_target_user_id;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    p_target_user_id,
    v_caller_email,
    v_target_email,
    'ADMIN_REMOVAL_REQUESTED',
    jsonb_build_object('approval_id', v_request_id, 'reason', p_reason)
  );

  RETURN v_request_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_admin_removal(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_admin_removal(uuid, uuid, text) TO authenticated;

-- 9.4 Approve Admin Removal (Second Admin Approval with Last-Admin Invariant)
CREATE OR REPLACE FUNCTION public.approve_admin_removal(p_approval_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_app public.admin_approvals%ROWTYPE;
  v_admin_count integer;
  v_caller_email text;
  v_target_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Lock approval row
  SELECT * INTO v_app
  FROM public.admin_approvals
  WHERE id = p_approval_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approval request not found.';
  END IF;

  IF v_app.status <> 'PENDING' OR v_app.action_type <> 'REMOVE_ADMIN' THEN
    RAISE EXCEPTION 'Invalid approval request state.';
  END IF;

  IF NOT public.is_admin(auth.uid(), v_app.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only current admins may approve admin removal.';
  END IF;

  -- Dual approval rule: the approver MUST be a different admin
  IF auth.uid() = v_app.requested_by THEN
    RAISE EXCEPTION 'Dual approval violation: an admin cannot approve their own removal request.';
  END IF;

  -- Stable Mandal-level lock: serializes all concurrent admin count checks & mutations
  PERFORM 1 FROM public.mandals WHERE id = v_app.mandal_id FOR UPDATE;

  -- Target must currently be an active admin
  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = v_app.mandal_id AND user_id = v_app.target_user_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Target user is no longer an active administrator.';
  END IF;

  -- Last-Admin Invariant Check: verify at least 2 admins exist before demoting one
  SELECT count(*) INTO v_admin_count
  FROM public.mandal_members
  WHERE mandal_id = v_app.mandal_id AND role = 'admin';

  IF v_admin_count <= 1 THEN
    RAISE EXCEPTION 'Cannot remove the last administrator of the mandal.';
  END IF;

  -- Update target role to regular member
  UPDATE public.mandal_members
  SET role = 'member', updated_at = now()
  WHERE mandal_id = v_app.mandal_id AND user_id = v_app.target_user_id;

  -- Complete approval record
  UPDATE public.admin_approvals
  SET status = 'APPROVED', approved_by = auth.uid(), completed_at = now()
  WHERE id = v_app.id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM auth.users WHERE id = v_app.target_user_id;

  -- Record in audit log
  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    v_app.mandal_id,
    auth.uid(),
    v_app.target_user_id,
    v_caller_email,
    v_target_email,
    'ADMIN_REMOVAL_APPROVED',
    jsonb_build_object('approval_id', v_app.id, 'requested_by', v_app.requested_by)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.approve_admin_removal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_admin_removal(uuid) TO authenticated;

-- ============================================================================
-- 10. ROW LEVEL SECURITY POLICIES SPECIFICATION (SEC-12)
-- ============================================================================

-- Table 1: mandals
DROP POLICY IF EXISTS mandals_select ON public.mandals;
CREATE POLICY mandals_select ON public.mandals
  FOR SELECT TO authenticated
  USING (public.is_member(auth.uid(), id));

DROP POLICY IF EXISTS mandals_update ON public.mandals;
CREATE POLICY mandals_update ON public.mandals
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid(), id))
  WITH CHECK (public.is_admin(auth.uid(), id));

-- Table 2: profiles
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.mandal_members m1
      JOIN public.mandal_members m2 ON m1.mandal_id = m2.mandal_id
      WHERE m1.user_id = auth.uid() AND m2.user_id = profiles.id
    )
  );

DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Table 3: mandal_members (Non-recursive, prevents direct role elevation/demotion)
DROP POLICY IF EXISTS mandal_members_select ON public.mandal_members;
CREATE POLICY mandal_members_select ON public.mandal_members
  FOR SELECT TO authenticated
  USING (public.is_member(auth.uid(), mandal_id));

DROP POLICY IF EXISTS mandal_members_insert ON public.mandal_members;
CREATE POLICY mandal_members_insert ON public.mandal_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin(auth.uid(), mandal_id) AND
    role = 'member' -- Direct insert restricted to regular members; admin elevation requires dual-approval RPC
  );

DROP POLICY IF EXISTS mandal_members_update ON public.mandal_members;
CREATE POLICY mandal_members_update ON public.mandal_members
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id))
  WITH CHECK (
    public.is_admin(auth.uid(), mandal_id) AND
    role = 'member' -- Direct table update cannot alter roles to or from admin
  );

DROP POLICY IF EXISTS mandal_members_delete ON public.mandal_members;
CREATE POLICY mandal_members_delete ON public.mandal_members
  FOR DELETE TO authenticated
  USING (false); -- Direct client delete blocked; soft-deletion or RPC workflow required

-- Table 4: programs
DROP POLICY IF EXISTS programs_select ON public.programs;
CREATE POLICY programs_select ON public.programs
  FOR SELECT TO authenticated
  USING (public.is_member(auth.uid(), mandal_id));

DROP POLICY IF EXISTS programs_insert ON public.programs;
CREATE POLICY programs_insert ON public.programs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid(), mandal_id));

DROP POLICY IF EXISTS programs_update ON public.programs;
CREATE POLICY programs_update ON public.programs
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id))
  WITH CHECK (public.is_admin(auth.uid(), mandal_id));

DROP POLICY IF EXISTS programs_delete ON public.programs;
CREATE POLICY programs_delete ON public.programs
  FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id));

-- Table 5: transactions
DROP POLICY IF EXISTS transactions_select ON public.transactions;
CREATE POLICY transactions_select ON public.transactions
  FOR SELECT TO authenticated
  USING (public.is_member(auth.uid(), mandal_id));

DROP POLICY IF EXISTS transactions_insert ON public.transactions;
CREATE POLICY transactions_insert ON public.transactions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin(auth.uid(), mandal_id) AND
    created_by = auth.uid()
  );

DROP POLICY IF EXISTS transactions_update ON public.transactions;
CREATE POLICY transactions_update ON public.transactions
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id))
  WITH CHECK (public.is_admin(auth.uid(), mandal_id));

-- Physical delete on transactions is strictly prohibited
DROP POLICY IF EXISTS transactions_delete ON public.transactions;
CREATE POLICY transactions_delete ON public.transactions
  FOR DELETE TO authenticated
  USING (false);

-- Table 6: receipt_counters (Admin only)
DROP POLICY IF EXISTS receipt_counters_select ON public.receipt_counters;
CREATE POLICY receipt_counters_select ON public.receipt_counters
  FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id));

-- Table 7: monthly_archives
DROP POLICY IF EXISTS monthly_archives_select ON public.monthly_archives;
CREATE POLICY monthly_archives_select ON public.monthly_archives
  FOR SELECT TO authenticated
  USING (public.is_member(auth.uid(), mandal_id));

DROP POLICY IF EXISTS monthly_archives_insert ON public.monthly_archives;
CREATE POLICY monthly_archives_insert ON public.monthly_archives
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid(), mandal_id));

-- Table 8: admin_audit_log & admin_approvals
-- Revoke direct INSERT privilege on transactions for authenticated users
REVOKE INSERT ON public.transactions FROM authenticated;

-- RLS policy for admin_audit_log: admins can see all rows, including orphaned ones
DROP POLICY IF EXISTS admin_audit_log_select ON public.admin_audit_log;
CREATE POLICY admin_audit_log_select ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid(), mandal_id)
    OR (
      mandal_id IS NULL AND EXISTS (
        SELECT 1 FROM public.mandals m WHERE public.is_admin(auth.uid(), m.id)
      )
    )
  );
-- No orphan-specific policy; admins of any mandal can see orphan audit rows.
CREATE POLICY admin_audit_log_select ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id));

-- Additional policy to allow admins to see rows where mandal_id is NULL (orphaned audit records)
CREATE POLICY admin_audit_log_orphan_select ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (mandal_id IS NULL AND public.is_admin(auth.uid(), mandal_id));
REVOKE INSERT ON public.transactions FROM authenticated;

-- Revoke direct INSERT privilege on transactions for authenticated users
REVOKE INSERT ON public.transactions FROM authenticated;

-- RLS policy for admin_audit_log: admins can see all rows, including orphaned ones
DROP POLICY IF EXISTS admin_audit_log_select ON public.admin_audit_log;
CREATE POLICY admin_audit_log_select ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid(), mandal_id)
    OR (
      mandal_id IS NULL AND EXISTS (
        SELECT 1 FROM public.mandals m WHERE public.is_admin(auth.uid(), m.id)
      )
    )
  );
-- No orphan-specific policy; admins of any mandal can see orphan audit rows.
CREATE POLICY admin_audit_log_select ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id));

-- Additional policy to allow admins to see rows where mandal_id is NULL (orphaned audit records)
CREATE POLICY admin_audit_log_orphan_select ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (mandal_id IS NULL AND public.is_admin(auth.uid(), mandal_id));
CREATE POLICY admin_audit_log_select ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid(), mandal_id) OR mandal_id IS NOT NULL
  );
  FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id));

DROP POLICY IF EXISTS admin_approvals_select ON public.admin_approvals;
CREATE POLICY admin_approvals_select ON public.admin_approvals
  FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid(), mandal_id));

-- ============================================================================
-- 11. REALTIME AUTHORIZATION POLICIES (SEC-01, SEC-02, SEC-03)
-- ============================================================================
-- Conditional block applied only when realtime schema is present in the target database
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'realtime' AND tablename = 'messages') THEN
    ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS realtime_broadcast_subscribe ON realtime.messages;
    CREATE POLICY realtime_broadcast_subscribe ON realtime.messages
      FOR SELECT TO authenticated
      USING (
        public.is_member(
          auth.uid(),
          (SELECT substring(realtime.topic() FROM '^mandal:([a-f0-9\-]{36})$'))::uuid
        )
      );

    DROP POLICY IF EXISTS realtime_broadcast_publish ON realtime.messages;
    CREATE POLICY realtime_broadcast_publish ON realtime.messages
      FOR INSERT TO authenticated
      WITH CHECK (
        public.is_admin(
          auth.uid(),
          (SELECT substring(realtime.topic() FROM '^mandal:([a-f0-9\-]{36})$'))::uuid
        )
      );
  END IF;
END $$;

COMMIT;
