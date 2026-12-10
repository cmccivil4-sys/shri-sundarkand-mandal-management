-- 06_phase3_1_rpc_rls_and_security_corrections.sql – Phase 3.1 Security, Audit, Legacy Reconciliation & Grant Corrections
-- Project: Shri Sundarkand Mandal Hisab Vyavasthapan
-- Dependencies:
--   * Must run after 05_phase3_1_preflight_and_ledger_alignment.sql.
--   * Supersedes 04_phase3_rpc_rls_and_bootstrap.sql (and is fully idempotent if 04 was already applied).
-- SAFETY NOTICE:
--   * Strictly forward-only, transactional, and enforces least-privilege table grants + RLS.
--   * Prevents cross-user probing via is_member() / is_admin() while preserving RLS policy compatibility.
--   * Never guesses legacy tx_type values; requires explicit admin reconciliation.
--   * Do NOT execute without explicit authorization and database backup.

BEGIN;

-- ============================================================================
-- 1. NON-PROBING RLS MEMBERSHIP HELPERS & IMMUTABILITY TRIGGERS
-- ============================================================================

-- Zero-argument-user-id self-only helpers (impossible to probe another user)
CREATE OR REPLACE FUNCTION public.is_current_member(p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_mandal IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.mandal_members
      WHERE user_id = auth.uid()
        AND mandal_id = p_mandal
        AND is_active = true
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_current_admin(p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_mandal IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.mandal_members
      WHERE user_id = auth.uid()
        AND mandal_id = p_mandal
        AND role = 'admin'
        AND is_active = true
    )
  END;
$$;

-- Hardened 2-arg helpers: preserve signature compatibility for RLS policies
-- (including realtime.messages) while blocking probing of arbitrary p_user UUIDs.
CREATE OR REPLACE FUNCTION public.is_member(p_user uuid, p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL
      OR p_user IS NULL
      OR p_mandal IS NULL
      OR p_user IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.mandal_members
      WHERE user_id = auth.uid()
        AND mandal_id = p_mandal
        AND is_active = true
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin(p_user uuid, p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL
      OR p_user IS NULL
      OR p_mandal IS NULL
      OR p_user IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.mandal_members
      WHERE user_id = auth.uid()
        AND mandal_id = p_mandal
        AND role = 'admin'
        AND is_active = true
    )
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_current_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_member(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.is_current_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_admin(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.is_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_member(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.is_admin(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_created_by()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.created_by := auth.uid();
  END IF;
  IF NEW.tx_type IS NULL OR NEW.tx_type NOT IN ('INCOME', 'EXPENSE') THEN
    RAISE EXCEPTION 'Explicit transaction type (INCOME or EXPENSE) is required for new transactions.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_transaction_immutable_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.receipt_number IS NOT NULL AND NEW.receipt_number IS DISTINCT FROM OLD.receipt_number THEN
    RAISE EXCEPTION 'Receipt number cannot be altered once allocated.';
  END IF;

  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Transaction creator (created_by) cannot be modified.';
  END IF;

  IF NEW.mandal_id IS DISTINCT FROM OLD.mandal_id THEN
    RAISE EXCEPTION 'Mandal ownership cannot be transferred.';
  END IF;

  IF OLD.tx_type IS NOT NULL AND NEW.tx_type IS DISTINCT FROM OLD.tx_type THEN
    RAISE EXCEPTION 'Transaction type (INCOME/EXPENSE) cannot be changed after classification.';
  END IF;

  IF OLD.tx_type IS NULL AND NEW.tx_type IS NOT NULL THEN
    IF current_setting('app.legacy_tx_classification', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Unclassified legacy transactions may only be classified via classify_legacy_transaction().';
    END IF;
    IF NEW.tx_type IS NULL OR NEW.tx_type NOT IN ('INCOME', 'EXPENSE') THEN
      RAISE EXCEPTION 'Invalid legacy tx_type classification: must be INCOME or EXPENSE.';
    END IF;
  END IF;

  IF OLD.cancelled = true AND NEW.cancelled = false THEN
    RAISE EXCEPTION 'Cancelled transactions cannot be un-cancelled; create a new entry instead.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_scoped_ownership_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.mandal_id IS DISTINCT FROM OLD.mandal_id THEN
    RAISE EXCEPTION 'Mandal ownership cannot be transferred.';
  END IF;
  IF OLD.created_by IS NOT NULL AND NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Creator attribution (created_by) cannot be altered.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_enforce_created_by ON public.transactions;
CREATE TRIGGER trg_transactions_enforce_created_by
BEFORE INSERT ON public.transactions
FOR EACH ROW
EXECUTE FUNCTION public.enforce_created_by();

DROP TRIGGER IF EXISTS trg_transactions_protect_immutable ON public.transactions;
CREATE TRIGGER trg_transactions_protect_immutable
BEFORE UPDATE ON public.transactions
FOR EACH ROW
EXECUTE FUNCTION public.protect_transaction_immutable_fields();

DROP TRIGGER IF EXISTS trg_programs_protect_ownership ON public.programs;
CREATE TRIGGER trg_programs_protect_ownership
BEFORE UPDATE ON public.programs
FOR EACH ROW
EXECUTE FUNCTION public.protect_scoped_ownership_immutable();

DROP TRIGGER IF EXISTS trg_directory_members_protect_ownership ON public.mandal_directory_members;
CREATE TRIGGER trg_directory_members_protect_ownership
BEFORE UPDATE ON public.mandal_directory_members
FOR EACH ROW
EXECUTE FUNCTION public.protect_scoped_ownership_immutable();

-- ============================================================================
-- 2. FIRST-ADMIN SINGLE-MANDAL BOOTSTRAP RPC
-- ============================================================================

CREATE OR REPLACE FUNCTION public.bootstrap_mandal(
  p_mandal_name text,
  p_registration_number text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_max_members integer DEFAULT 5
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_confirmed_at timestamptz;
  v_mandal_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required for Mandal bootstrap.';
  END IF;

  IF p_mandal_name IS NULL OR length(btrim(p_mandal_name)) = 0 THEN
    RAISE EXCEPTION 'Mandal name is required.';
  END IF;

  IF p_max_members IS NULL OR p_max_members < 2 OR p_max_members > 5 THEN
    RAISE EXCEPTION 'Authorized member capacity must be between 2 and 5.';
  END IF;

  SELECT email, email_confirmed_at
  INTO v_email, v_confirmed_at
  FROM auth.users
  WHERE id = v_user_id;

  IF v_email IS NULL OR v_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Verified email account is required before bootstrapping the Mandal.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('shri_sundarkand_single_mandal_bootstrap'));

  IF EXISTS (SELECT 1 FROM public.mandals) THEN
    RAISE EXCEPTION 'Mandal is already initialized. Additional Mandals cannot be bootstrapped; request an invitation from an existing administrator.';
  END IF;

  INSERT INTO public.profiles (id, full_name)
  VALUES (v_user_id, COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(v_email, '@', 1)))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.mandals (
    name,
    registration_number,
    address,
    max_authorized_members,
    bootstrap_completed_at
  ) VALUES (
    btrim(p_mandal_name),
    NULLIF(btrim(p_registration_number), ''),
    NULLIF(btrim(p_address), ''),
    p_max_members,
    now()
  )
  RETURNING id INTO v_mandal_id;

  INSERT INTO public.mandal_members (mandal_id, user_id, role, is_active)
  VALUES (v_mandal_id, v_user_id, 'admin', true);

  INSERT INTO public.receipt_counters (mandal_id, next_counter)
  VALUES (v_mandal_id, 1);

  INSERT INTO public.mandal_settings (
    mandal_id,
    mandal_name,
    registration_number,
    address,
    updated_by
  ) VALUES (
    v_mandal_id,
    btrim(p_mandal_name),
    NULLIF(btrim(p_registration_number), ''),
    NULLIF(btrim(p_address), ''),
    v_user_id
  );

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    v_mandal_id,
    v_user_id,
    v_user_id,
    v_email,
    v_email,
    'MANDAL_BOOTSTRAPPED',
    jsonb_build_object(
      'mandal_name', btrim(p_mandal_name),
      'max_authorized_members', p_max_members
    )
  );

  RETURN v_mandal_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bootstrap_mandal(text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bootstrap_mandal(text, text, text, integer) TO authenticated;

-- ============================================================================
-- 3. MEMBER INVITATIONS & ROLE MANAGEMENT RPCS (2-5 MEMBER CAP)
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

  UPDATE public.mandal_invitations
  SET revoked_at = now(), revoked_by = auth.uid()
  WHERE mandal_id = p_mandal_id
    AND lower(email::text) = lower(p_email::text)
    AND used = false
    AND revoked_at IS NULL
    AND expires_at <= now();

  IF EXISTS (
    SELECT 1 FROM public.mandal_invitations
    WHERE mandal_id = p_mandal_id
      AND lower(email::text) = lower(p_email::text)
      AND used = false
      AND revoked_at IS NULL
      AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'An active pending invitation already exists for this email.';
  END IF;

  SELECT count(*) INTO v_active_members
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id AND is_active = true;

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
    p_email::text,
    'MEMBER_INVITED',
    jsonb_build_object('invitation_id', v_invite_id, 'expires_at', p_expires_at)
  );

  RETURN v_invite_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invite_member_to_mandal(uuid, citext, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_member_to_mandal(uuid, citext, text, text, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_invitation(p_invitation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inv public.mandal_invitations%ROWTYPE;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_inv
  FROM public.mandal_invitations
  WHERE id = p_invitation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found.';
  END IF;

  IF NOT public.is_current_admin(v_inv.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may revoke invitations.';
  END IF;

  IF v_inv.used OR v_inv.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation is already used or revoked.';
  END IF;

  UPDATE public.mandal_invitations
  SET revoked_at = now(), revoked_by = auth.uid()
  WHERE id = v_inv.id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, target_email, action, details
  ) VALUES (
    v_inv.mandal_id,
    auth.uid(),
    v_caller_email,
    v_inv.email::text,
    'INVITATION_REVOKED',
    jsonb_build_object('invitation_id', v_inv.id)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.revoke_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_invitation(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.get_admin_invitations();
CREATE OR REPLACE FUNCTION public.get_admin_invitations()
RETURNS TABLE (
  id uuid,
  mandal_id uuid,
  email citext,
  role text,
  expires_at timestamptz,
  created_at timestamptz,
  used boolean,
  revoked_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id, mandal_id, email, role, expires_at, created_at, used, revoked_at
  FROM public.mandal_invitations
  WHERE public.is_current_admin(mandal_id)
  ORDER BY created_at DESC;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_invitations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_invitations() TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_invitation(p_token_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invite public.mandal_invitations%ROWTYPE;
  v_caller_email text;
  v_confirmed_at timestamptz;
  v_existing public.mandal_members%ROWTYPE;
  v_max_members integer;
  v_active_members integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_invite
  FROM public.mandal_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid invitation token.';
  END IF;

  IF v_invite.role = 'admin' THEN
    RAISE EXCEPTION 'Admin invitations are not allowed.';
  END IF;

  IF v_invite.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation token has been revoked.';
  END IF;

  IF v_invite.used THEN
    RAISE EXCEPTION 'Invitation token has already been used.';
  END IF;

  IF v_invite.expires_at <= now() THEN
    RAISE EXCEPTION 'Invitation token has expired.';
  END IF;

  SELECT email, email_confirmed_at
  INTO v_caller_email, v_confirmed_at
  FROM auth.users
  WHERE id = auth.uid();

  IF v_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Please verify your email address before accepting a Mandal invitation.';
  END IF;

  IF v_caller_email IS NULL OR lower(v_caller_email) <> lower(v_invite.email::text) THEN
    RAISE EXCEPTION 'Invitation email mismatch: authenticated email does not match invitation recipient.';
  END IF;

  SELECT max_authorized_members INTO v_max_members
  FROM public.mandals
  WHERE id = v_invite.mandal_id
  FOR UPDATE;

  SELECT * INTO v_existing
  FROM public.mandal_members
  WHERE mandal_id = v_invite.mandal_id AND user_id = auth.uid();

  IF FOUND AND v_existing.role = 'admin' AND v_invite.role = 'member' THEN
    RAISE EXCEPTION 'Cannot accept member invitation: caller is already an administrator.';
  END IF;

  IF NOT FOUND OR NOT v_existing.is_active THEN
    SELECT count(*) INTO v_active_members
    FROM public.mandal_members
    WHERE mandal_id = v_invite.mandal_id AND is_active = true;

    IF v_active_members >= v_max_members THEN
      RAISE EXCEPTION 'Authorized member capacity (%) reached for this Mandal.', v_max_members;
    END IF;
  END IF;

  INSERT INTO public.profiles (id, full_name)
  VALUES (auth.uid(), COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(v_caller_email, '@', 1)))
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.mandal_invitations
  SET used = true, used_at = now(), accepted_by = auth.uid()
  WHERE id = v_invite.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Failed to mark invitation used.';
  END IF;

  IF v_existing.id IS NULL THEN
    INSERT INTO public.mandal_members (mandal_id, user_id, role, is_active)
    VALUES (v_invite.mandal_id, auth.uid(), 'member', true);
  ELSIF NOT v_existing.is_active THEN
    UPDATE public.mandal_members
    SET is_active = true, deactivated_at = NULL, deactivated_by = NULL, deactivation_reason = NULL, updated_at = now()
    WHERE id = v_existing.id;
  END IF;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    v_invite.mandal_id,
    auth.uid(),
    auth.uid(),
    v_caller_email,
    v_caller_email,
    'INVITATION_ACCEPTED',
    jsonb_build_object('invitation_id', v_invite.id)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.accept_invitation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_invitation(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.promote_initial_co_admin(
  p_mandal_id uuid,
  p_target_user_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_count integer;
  v_caller_email text;
  v_target_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not an active administrator.';
  END IF;

  IF auth.uid() = p_target_user_id THEN
    RAISE EXCEPTION 'Self-promotion is prohibited.';
  END IF;

  PERFORM 1 FROM public.mandals WHERE id = p_mandal_id FOR UPDATE;

  SELECT count(*) INTO v_admin_count
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id AND role = 'admin' AND is_active = true;

  IF v_admin_count <> 1 THEN
    RAISE EXCEPTION 'Direct co-admin promotion is only allowed during single-admin onboarding. Use dual-admin approval workflow.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id AND role = 'member' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Target user must be an active member of this Mandal.';
  END IF;

  UPDATE public.mandal_members
  SET role = 'admin', updated_at = now()
  WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id;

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
    'INITIAL_CO_ADMIN_PROMOTED',
    jsonb_build_object('reason', p_reason)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.promote_initial_co_admin(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_initial_co_admin(uuid, uuid, text) TO authenticated;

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

  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active admins can request admin promotions.';
  END IF;

  IF auth.uid() = p_target_user_id THEN
    RAISE EXCEPTION 'Self-promotion is prohibited.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id AND role = 'member' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Target user must be an active member of the mandal.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.admin_approvals
    WHERE mandal_id = p_mandal_id AND action_type = 'PROMOTE_ADMIN'
      AND target_user_id = p_target_user_id AND status = 'PENDING'
  ) THEN
    RAISE EXCEPTION 'A pending promotion request already exists for this user.';
  END IF;

  INSERT INTO public.admin_approvals (
    mandal_id, action_type, target_user_id, requested_by, reason, status
  ) VALUES (
    p_mandal_id, 'PROMOTE_ADMIN', p_target_user_id, auth.uid(), p_reason, 'PENDING'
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

REVOKE EXECUTE ON FUNCTION public.request_admin_promotion(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_admin_promotion(uuid, uuid, text) TO authenticated;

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

  SELECT * INTO v_app FROM public.admin_approvals WHERE id = p_approval_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approval request not found.';
  END IF;

  IF v_app.status <> 'PENDING' OR v_app.action_type <> 'PROMOTE_ADMIN' THEN
    RAISE EXCEPTION 'Invalid approval request state.';
  END IF;

  IF NOT public.is_current_admin(v_app.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active admins may approve promotion.';
  END IF;

  IF auth.uid() = v_app.requested_by THEN
    RAISE EXCEPTION 'Dual approval violation: an admin cannot approve their own promotion request.';
  END IF;

  PERFORM 1 FROM public.mandals WHERE id = v_app.mandal_id FOR UPDATE;

  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = v_app.mandal_id AND user_id = v_app.target_user_id AND role = 'member' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Target user is no longer an eligible active member for promotion.';
  END IF;

  UPDATE public.mandal_members
  SET role = 'admin', updated_at = now()
  WHERE mandal_id = v_app.mandal_id AND user_id = v_app.target_user_id;

  UPDATE public.admin_approvals
  SET status = 'APPROVED', approved_by = auth.uid(), completed_at = now()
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
    'ADMIN_PROMOTION_APPROVED',
    jsonb_build_object('approval_id', v_app.id, 'requested_by', v_app.requested_by)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.approve_admin_promotion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_admin_promotion(uuid) TO authenticated;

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

  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active admins can request admin removal.';
  END IF;

  IF auth.uid() = p_target_user_id THEN
    RAISE EXCEPTION 'Self-removal via approval workflow is prohibited.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id AND role = 'admin' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Target user is not currently an active administrator.';
  END IF;

  SELECT count(*) INTO v_admin_count
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id AND role = 'admin' AND is_active = true;

  IF v_admin_count <= 1 THEN
    RAISE EXCEPTION 'Cannot remove the last active administrator of the mandal.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.admin_approvals
    WHERE mandal_id = p_mandal_id AND action_type = 'REMOVE_ADMIN'
      AND target_user_id = p_target_user_id AND status = 'PENDING'
  ) THEN
    RAISE EXCEPTION 'A pending removal request already exists for this admin.';
  END IF;

  INSERT INTO public.admin_approvals (
    mandal_id, action_type, target_user_id, requested_by, reason, status
  ) VALUES (
    p_mandal_id, 'REMOVE_ADMIN', p_target_user_id, auth.uid(), p_reason, 'PENDING'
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

REVOKE EXECUTE ON FUNCTION public.request_admin_removal(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_admin_removal(uuid, uuid, text) TO authenticated;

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

  SELECT * INTO v_app FROM public.admin_approvals WHERE id = p_approval_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approval request not found.';
  END IF;

  IF v_app.status <> 'PENDING' OR v_app.action_type <> 'REMOVE_ADMIN' THEN
    RAISE EXCEPTION 'Invalid approval request state.';
  END IF;

  IF NOT public.is_current_admin(v_app.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active admins may approve admin removal.';
  END IF;

  IF auth.uid() = v_app.requested_by THEN
    RAISE EXCEPTION 'Dual approval violation: an admin cannot approve their own removal request.';
  END IF;

  PERFORM 1 FROM public.mandals WHERE id = v_app.mandal_id FOR UPDATE;

  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE mandal_id = v_app.mandal_id AND user_id = v_app.target_user_id AND role = 'admin' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Target user is no longer an active administrator.';
  END IF;

  SELECT count(*) INTO v_admin_count
  FROM public.mandal_members
  WHERE mandal_id = v_app.mandal_id AND role = 'admin' AND is_active = true;

  IF v_admin_count <= 1 THEN
    RAISE EXCEPTION 'Cannot remove the last active administrator of the mandal.';
  END IF;

  UPDATE public.mandal_members
  SET role = 'member', updated_at = now()
  WHERE mandal_id = v_app.mandal_id AND user_id = v_app.target_user_id;

  UPDATE public.admin_approvals
  SET status = 'APPROVED', approved_by = auth.uid(), completed_at = now()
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
    'ADMIN_REMOVAL_APPROVED',
    jsonb_build_object('approval_id', v_app.id, 'requested_by', v_app.requested_by)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.approve_admin_removal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_admin_removal(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.reject_admin_approval(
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

  SELECT * INTO v_app FROM public.admin_approvals WHERE id = p_approval_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approval request not found.';
  END IF;

  IF v_app.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Only pending approval requests may be rejected.';
  END IF;

  IF NOT public.is_current_admin(v_app.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may reject approval requests.';
  END IF;

  IF auth.uid() = v_app.requested_by THEN
    RAISE EXCEPTION 'Requester cannot reject via peer review; another active administrator must reject.';
  END IF;

  UPDATE public.admin_approvals
  SET status = 'REJECTED',
      approved_by = auth.uid(),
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
    'ADMIN_APPROVAL_REJECTED',
    jsonb_build_object('approval_id', v_app.id, 'action_type', v_app.action_type, 'reason', p_reason)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reject_admin_approval(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_admin_approval(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_mandal_member_status(
  p_mandal_id uuid,
  p_target_user_id uuid,
  p_active boolean,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target public.mandal_members%ROWTYPE;
  v_max_members integer;
  v_active_members integer;
  v_caller_email text;
  v_target_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may change member status.';
  END IF;

  IF p_active IS NULL THEN
    RAISE EXCEPTION 'Member active status (true or false) is required.';
  END IF;

  SELECT max_authorized_members INTO v_max_members
  FROM public.mandals WHERE id = p_mandal_id FOR UPDATE;

  SELECT * INTO v_target
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member record not found.';
  END IF;

  IF v_target.role = 'admin' AND p_active = false THEN
    RAISE EXCEPTION 'Cannot deactivate an administrator directly; demote via dual-admin removal workflow first.';
  END IF;

  IF p_active = true AND NOT v_target.is_active THEN
    SELECT count(*) INTO v_active_members
    FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND is_active = true;

    IF v_active_members >= v_max_members THEN
      RAISE EXCEPTION 'Authorized member capacity (%) reached; cannot reactivate member.', v_max_members;
    END IF;
  END IF;

  UPDATE public.mandal_members
  SET is_active = p_active,
      deactivated_at = CASE WHEN p_active THEN NULL ELSE now() END,
      deactivated_by = CASE WHEN p_active THEN NULL ELSE auth.uid() END,
      deactivation_reason = CASE WHEN p_active THEN NULL ELSE NULLIF(btrim(p_reason), '') END,
      updated_at = now()
  WHERE id = v_target.id;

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
    CASE WHEN p_active THEN 'MEMBER_REACTIVATED' ELSE 'MEMBER_DEACTIVATED' END,
    jsonb_build_object('reason', p_reason)
  );

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_mandal_member_status(uuid, uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_mandal_member_status(uuid, uuid, boolean, text) TO authenticated;

-- ============================================================================
-- 4. CONCURRENCY-SAFE RECEIPT ALLOCATION, LEDGER RPCS & FULL AUDIT DIFFS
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
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_admin(p_mandal) THEN
    RAISE EXCEPTION 'Access denied: caller is not an active administrator of this mandal.';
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
$$;

REVOKE EXECUTE ON FUNCTION public.generate_receipt_number(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_receipt_number(uuid) TO authenticated;

-- Drop legacy 10-arg signature from 02_security_hardening.sql if still present
DROP FUNCTION IF EXISTS public.create_mandal_transaction(uuid, date, text, text, numeric, text, text, uuid, text, boolean);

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
AS $$
DECLARE
  v_receipt_number text := NULL;
  v_tx public.transactions;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may record transactions.';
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
$$;

REVOKE EXECUTE ON FUNCTION public.create_mandal_transaction(uuid, text, date, text, text, numeric, text, text, uuid, text, text, text, boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_mandal_transaction(uuid, text, date, text, text, numeric, text, text, uuid, text, text, text, boolean, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_expense_for_approval(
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
  p_document_ref text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_member(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not an active member of this Mandal.';
  END IF;

  IF p_date IS NULL OR length(btrim(COALESCE(p_category, ''))) = 0 OR length(btrim(COALESCE(p_description, ''))) = 0 THEN
    RAISE EXCEPTION 'Date, category, and description are required.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid expense amount: must be greater than zero.';
  END IF;

  IF p_payment_mode IS NULL OR p_payment_mode NOT IN ('CASH', 'BANK', 'UPI')
     OR p_scope IS NULL OR p_scope NOT IN ('REGULAR', 'PROGRAM') THEN
    RAISE EXCEPTION 'Invalid payment_mode or scope.';
  END IF;

  IF p_scope = 'PROGRAM' THEN
    IF p_program_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.programs WHERE id = p_program_id AND mandal_id = p_mandal_id
    ) THEN
      RAISE EXCEPTION 'Valid program belonging to the Mandal is required for PROGRAM scope.';
    END IF;
  ELSIF p_program_id IS NOT NULL THEN
    RAISE EXCEPTION 'Program ID must be null for REGULAR scope.';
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
    receipt_required,
    vendor,
    voucher_number,
    document_ref,
    approval_status
  ) VALUES (
    p_mandal_id,
    'EXPENSE',
    p_date,
    btrim(p_category),
    btrim(p_description),
    p_amount,
    p_payment_mode,
    p_scope,
    p_program_id,
    NULLIF(btrim(p_notes), ''),
    auth.uid(),
    false,
    NULLIF(btrim(p_vendor), ''),
    NULLIF(btrim(p_voucher_number), ''),
    NULLIF(btrim(p_document_ref), ''),
    'PENDING'
  )
  RETURNING * INTO v_tx;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    v_caller_email,
    'EXPENSE_SUBMITTED',
    jsonb_build_object('transaction_id', v_tx.id, 'amount', v_tx.amount, 'category', v_tx.category)
  );

  RETURN v_tx;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_expense_for_approval(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_expense_for_approval(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text) TO authenticated;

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

-- Edit transaction with complete financial before/after audit diff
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

CREATE OR REPLACE FUNCTION public.cancel_mandal_transaction(
  p_transaction_id uuid,
  p_cancel_reason text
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

  IF p_cancel_reason IS NULL OR length(btrim(p_cancel_reason)) = 0 THEN
    RAISE EXCEPTION 'Cancellation reason is mandatory.';
  END IF;

  SELECT * INTO v_old FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF NOT public.is_current_admin(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may cancel transactions.';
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
$$;

REVOKE EXECUTE ON FUNCTION public.cancel_mandal_transaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_mandal_transaction(uuid, text) TO authenticated;

-- ============================================================================
-- 5. SAFE LEGACY TX_TYPE RECONCILIATION WORKFLOW (NO GUESSING)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_unclassified_legacy_transactions(p_mandal_id uuid)
RETURNS TABLE (
  id uuid,
  date date,
  category text,
  description text,
  amount numeric,
  payment_mode text,
  scope text,
  program_id uuid,
  receipt_number text,
  notes text,
  cancelled boolean,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may view the legacy reconciliation queue.';
  END IF;

  RETURN QUERY
  SELECT t.id, t.date, t.category, t.description, t.amount, t.payment_mode,
         t.scope, t.program_id, t.receipt_number, t.notes, t.cancelled, t.created_at
  FROM public.transactions t
  WHERE t.mandal_id = p_mandal_id
    AND t.tx_type IS NULL
  ORDER BY t.date ASC, t.created_at ASC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_unclassified_legacy_transactions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unclassified_legacy_transactions(uuid) TO authenticated;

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
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may inspect legacy reconciliation status.';
  END IF;

  SELECT
    count(*) FILTER (WHERE NOT cancelled),
    count(*) FILTER (WHERE cancelled),
    COALESCE(sum(amount) FILTER (WHERE NOT cancelled), 0),
    count(*) FILTER (WHERE receipt_number IS NOT NULL)
  INTO
    v_unclassified_active_count,
    v_unclassified_cancelled_count,
    v_unclassified_active_amount,
    v_unclassified_with_receipt
  FROM public.transactions
  WHERE mandal_id = p_mandal_id
    AND tx_type IS NULL;

  RETURN jsonb_build_object(
    'unclassified_active_count', COALESCE(v_unclassified_active_count, 0),
    'unclassified_cancelled_count', COALESCE(v_unclassified_cancelled_count, 0),
    'unclassified_total_count', COALESCE(v_unclassified_active_count, 0) + COALESCE(v_unclassified_cancelled_count, 0),
    'unclassified_active_amount', COALESCE(v_unclassified_active_amount, 0),
    'unclassified_with_receipt_count', COALESCE(v_unclassified_with_receipt, 0),
    'is_fully_reconciled', (COALESCE(v_unclassified_active_count, 0) + COALESCE(v_unclassified_cancelled_count, 0)) = 0
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_legacy_reconciliation_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_legacy_reconciliation_status(uuid) TO authenticated;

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

  IF p_tx_type = 'EXPENSE' AND v_old.receipt_number IS NOT NULL THEN
    RAISE EXCEPTION 'Transaction carries receipt number % and violates EXPENSE non-receipt constraint. Verify source document or classify as INCOME.', v_old.receipt_number;
  END IF;

  -- Transaction-local authorization flag checked by protect_transaction_immutable_fields()
  PERFORM set_config('app.legacy_tx_classification', 'true', true);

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
-- 6. SETTINGS, ARCHIVES & LEGACY-AWARE FINANCIAL SUMMARY RPCS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.upsert_mandal_settings(
  p_mandal_id uuid,
  p_mandal_name text,
  p_registration_number text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_currency_symbol text DEFAULT '₹',
  p_default_payment_mode text DEFAULT 'CASH',
  p_default_scope text DEFAULT 'REGULAR',
  p_show_cancelled_in_reports boolean DEFAULT true,
  p_include_payment_breakdown_in_export boolean DEFAULT true
)
RETURNS public.mandal_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_res public.mandal_settings;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may update Mandal settings.';
  END IF;

  IF p_mandal_name IS NULL OR length(btrim(p_mandal_name)) = 0 THEN
    RAISE EXCEPTION 'Mandal name cannot be empty.';
  END IF;

  IF p_default_payment_mode IS NULL OR p_default_payment_mode NOT IN ('CASH', 'BANK', 'UPI') THEN
    RAISE EXCEPTION 'Invalid default_payment_mode: must be CASH, BANK, or UPI.';
  END IF;

  IF p_default_scope IS NULL OR p_default_scope NOT IN ('REGULAR', 'PROGRAM') THEN
    RAISE EXCEPTION 'Invalid default_scope: must be REGULAR or PROGRAM.';
  END IF;

  INSERT INTO public.mandal_settings (
    mandal_id, mandal_name, registration_number, address, currency_symbol,
    default_payment_mode, default_scope, show_cancelled_in_reports,
    include_payment_breakdown_in_export, updated_by, updated_at
  ) VALUES (
    p_mandal_id,
    btrim(p_mandal_name),
    NULLIF(btrim(p_registration_number), ''),
    NULLIF(btrim(p_address), ''),
    COALESCE(NULLIF(btrim(p_currency_symbol), ''), '₹'),
    p_default_payment_mode,
    p_default_scope,
    COALESCE(p_show_cancelled_in_reports, true),
    COALESCE(p_include_payment_breakdown_in_export, true),
    auth.uid(),
    now()
  )
  ON CONFLICT (mandal_id) DO UPDATE SET
    mandal_name = EXCLUDED.mandal_name,
    registration_number = EXCLUDED.registration_number,
    address = EXCLUDED.address,
    currency_symbol = EXCLUDED.currency_symbol,
    default_payment_mode = EXCLUDED.default_payment_mode,
    default_scope = EXCLUDED.default_scope,
    show_cancelled_in_reports = EXCLUDED.show_cancelled_in_reports,
    include_payment_breakdown_in_export = EXCLUDED.include_payment_breakdown_in_export,
    updated_by = auth.uid(),
    updated_at = now()
  RETURNING * INTO v_res;

  UPDATE public.mandals
  SET name = v_res.mandal_name,
      registration_number = v_res.registration_number,
      address = v_res.address,
      updated_at = now()
  WHERE id = p_mandal_id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    v_caller_email,
    'SETTINGS_UPDATED',
    jsonb_build_object('mandal_name', v_res.mandal_name, 'default_payment_mode', v_res.default_payment_mode)
  );

  RETURN v_res;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.upsert_mandal_settings(uuid, text, text, text, text, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_mandal_settings(uuid, text, text, text, text, text, text, boolean, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.upsert_monthly_archive_metadata(
  p_mandal_id uuid,
  p_month text,
  p_snapshot jsonb,
  p_checksum text,
  p_transaction_count integer,
  p_archive_version text DEFAULT '1.0.0'
)
RETURNS public.monthly_archives
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_arch public.monthly_archives;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active administrators may store monthly archive metadata.';
  END IF;

  IF p_month IS NULL OR p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Invalid month format: expected YYYY-MM.';
  END IF;

  IF p_checksum IS NULL OR p_checksum !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid archive checksum: expected 64-character lowercase SHA-256 hex string.';
  END IF;

  INSERT INTO public.monthly_archives (
    mandal_id, month, snapshot, checksum, transaction_count, archive_version, created_by, updated_by, updated_at
  ) VALUES (
    p_mandal_id, p_month, p_snapshot, p_checksum, p_transaction_count, COALESCE(p_archive_version, '1.0.0'), auth.uid(), auth.uid(), now()
  )
  ON CONFLICT (mandal_id, month) DO UPDATE SET
    snapshot = EXCLUDED.snapshot,
    checksum = EXCLUDED.checksum,
    transaction_count = EXCLUDED.transaction_count,
    archive_version = EXCLUDED.archive_version,
    updated_by = auth.uid(),
    updated_at = now()
  RETURNING * INTO v_arch;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    v_caller_email,
    'MONTHLY_ARCHIVE_SYNCED',
    jsonb_build_object('month', p_month, 'checksum', p_checksum, 'transaction_count', p_transaction_count)
  );

  RETURN v_arch;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.upsert_monthly_archive_metadata(uuid, text, jsonb, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_monthly_archive_metadata(uuid, text, jsonb, text, integer, text) TO authenticated;

-- Financial summary explicitly enforces caller membership and surfaces unclassified legacy records
CREATE OR REPLACE FUNCTION public.get_mandal_financial_summary(
  p_mandal_id uuid,
  p_month text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_regular_income numeric;
  v_regular_expense numeric;
  v_program_income numeric;
  v_program_expense numeric;
  v_pending_count bigint;
  v_pending_amount numeric;
  v_rejected_count bigint;
  v_cancelled_count bigint;
  v_unclassified_count bigint;
  v_unclassified_amount numeric;
  v_regular_unclassified_amount numeric;
  v_program_unclassified_amount numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_member(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not an active member of this Mandal.';
  END IF;

  IF p_month IS NOT NULL AND p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Invalid month format: expected YYYY-MM.';
  END IF;

  SELECT
    COALESCE(sum(t.amount) FILTER (WHERE NOT t.cancelled AND t.approval_status = 'APPROVED' AND t.scope = 'REGULAR' AND t.tx_type = 'INCOME'), 0),
    COALESCE(sum(t.amount) FILTER (WHERE NOT t.cancelled AND t.approval_status = 'APPROVED' AND t.scope = 'REGULAR' AND t.tx_type = 'EXPENSE'), 0),
    COALESCE(sum(t.amount) FILTER (WHERE NOT t.cancelled AND t.approval_status = 'APPROVED' AND t.scope = 'PROGRAM' AND t.tx_type = 'INCOME'), 0),
    COALESCE(sum(t.amount) FILTER (WHERE NOT t.cancelled AND t.approval_status = 'APPROVED' AND t.scope = 'PROGRAM' AND t.tx_type = 'EXPENSE'), 0),
    COALESCE(count(*) FILTER (WHERE NOT t.cancelled AND t.tx_type = 'EXPENSE' AND t.approval_status = 'PENDING'), 0),
    COALESCE(sum(t.amount) FILTER (WHERE NOT t.cancelled AND t.tx_type = 'EXPENSE' AND t.approval_status = 'PENDING'), 0),
    COALESCE(count(*) FILTER (WHERE NOT t.cancelled AND t.tx_type = 'EXPENSE' AND t.approval_status = 'REJECTED'), 0),
    COALESCE(count(*) FILTER (WHERE t.cancelled), 0),
    COALESCE(count(*) FILTER (WHERE NOT t.cancelled AND t.tx_type IS NULL), 0),
    COALESCE(sum(t.amount) FILTER (WHERE NOT t.cancelled AND t.tx_type IS NULL), 0),
    COALESCE(sum(t.amount) FILTER (WHERE NOT t.cancelled AND t.tx_type IS NULL AND t.scope = 'REGULAR'), 0),
    COALESCE(sum(t.amount) FILTER (WHERE NOT t.cancelled AND t.tx_type IS NULL AND t.scope = 'PROGRAM'), 0)
  INTO
    v_regular_income,
    v_regular_expense,
    v_program_income,
    v_program_expense,
    v_pending_count,
    v_pending_amount,
    v_rejected_count,
    v_cancelled_count,
    v_unclassified_count,
    v_unclassified_amount,
    v_regular_unclassified_amount,
    v_program_unclassified_amount
  FROM public.transactions t
  WHERE t.mandal_id = p_mandal_id
    AND (p_month IS NULL OR to_char(t.date, 'YYYY-MM') = p_month);

  RETURN jsonb_build_object(
    'regular_income', v_regular_income,
    'regular_expense', v_regular_expense,
    'program_income', v_program_income,
    'program_expense', v_program_expense,
    'net_classified_balance', (v_regular_income + v_program_income) - (v_regular_expense + v_program_expense),
    'pending_expenses_count', v_pending_count,
    'pending_expenses_amount', v_pending_amount,
    'rejected_expenses_count', v_rejected_count,
    'cancelled_count', v_cancelled_count,
    'unclassified_count', v_unclassified_count,
    'unclassified_amount', v_unclassified_amount,
    'regular_unclassified_amount', v_regular_unclassified_amount,
    'program_unclassified_amount', v_program_unclassified_amount,
    'has_unclassified_legacy', v_unclassified_count > 0,
    'is_reconciled', v_unclassified_count = 0
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_mandal_financial_summary(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mandal_financial_summary(uuid, text) TO authenticated;

-- ============================================================================
-- 7. COMPLETE LEAST-PRIVILEGE GRANTS & EXACT RLS POLICY MATRIX
-- ============================================================================

-- Ensure RLS is enabled on every public application table
ALTER TABLE public.mandals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_archives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandal_directory_members ENABLE ROW LEVEL SECURITY;

-- Reset ALL table privileges across PUBLIC, anon, AND authenticated first
-- so default PostgreSQL/Supabase grants (INSERT/UPDATE/DELETE/TRUNCATE) never linger.
REVOKE ALL PRIVILEGES ON public.mandals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mandals TO authenticated;

REVOKE ALL PRIVILEGES ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;

REVOKE ALL PRIVILEGES ON public.mandal_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mandal_members TO authenticated;

REVOKE ALL PRIVILEGES ON public.programs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.programs TO authenticated;

REVOKE ALL PRIVILEGES ON public.transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.transactions TO authenticated;

REVOKE ALL PRIVILEGES ON public.receipt_counters FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.receipt_counters TO authenticated;

REVOKE ALL PRIVILEGES ON public.mandal_invitations FROM PUBLIC, anon, authenticated;

REVOKE ALL PRIVILEGES ON public.monthly_archives FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.monthly_archives TO authenticated;

REVOKE ALL PRIVILEGES ON public.admin_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_audit_log TO authenticated;

REVOKE ALL PRIVILEGES ON public.admin_approvals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_approvals TO authenticated;

REVOKE ALL PRIVILEGES ON public.mandal_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mandal_settings TO authenticated;

REVOKE ALL PRIVILEGES ON public.mandal_directory_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.mandal_directory_members TO authenticated;

-- RLS Policies (Self-only auth.uid() helpers, zero cross-Mandal leakage)
DROP POLICY IF EXISTS mandals_select ON public.mandals;
CREATE POLICY mandals_select ON public.mandals
  FOR SELECT TO authenticated
  USING (public.is_current_member(id));

DROP POLICY IF EXISTS mandals_update ON public.mandals;

DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid() OR EXISTS (
      SELECT 1
      FROM public.mandal_members m1
      JOIN public.mandal_members m2 ON m1.mandal_id = m2.mandal_id
      WHERE m1.user_id = auth.uid()
        AND m2.user_id = public.profiles.id
        AND m1.is_active = true
        AND m2.is_active = true
    )
  );

DROP POLICY IF EXISTS profiles_insert ON public.profiles;
CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS mandal_members_select ON public.mandal_members;
CREATE POLICY mandal_members_select ON public.mandal_members
  FOR SELECT TO authenticated
  USING (public.is_current_member(mandal_id));

DROP POLICY IF EXISTS mandal_members_insert ON public.mandal_members;
DROP POLICY IF EXISTS mandal_members_update ON public.mandal_members;
DROP POLICY IF EXISTS mandal_members_delete ON public.mandal_members;

DROP POLICY IF EXISTS programs_select ON public.programs;
CREATE POLICY programs_select ON public.programs
  FOR SELECT TO authenticated
  USING (public.is_current_member(mandal_id));

DROP POLICY IF EXISTS programs_insert ON public.programs;
CREATE POLICY programs_insert ON public.programs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_current_admin(mandal_id)
    AND (created_by IS NULL OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS programs_update ON public.programs;
CREATE POLICY programs_update ON public.programs
  FOR UPDATE TO authenticated
  USING (public.is_current_admin(mandal_id))
  WITH CHECK (
    public.is_current_admin(mandal_id)
    AND (updated_by IS NULL OR updated_by = auth.uid())
  );

DROP POLICY IF EXISTS programs_delete ON public.programs;
CREATE POLICY programs_delete ON public.programs
  FOR DELETE TO authenticated
  USING (
    public.is_current_admin(mandal_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.transactions t
      WHERE t.mandal_id = public.programs.mandal_id
        AND t.program_id = public.programs.id
    )
  );

DROP POLICY IF EXISTS transactions_select ON public.transactions;
CREATE POLICY transactions_select ON public.transactions
  FOR SELECT TO authenticated
  USING (public.is_current_member(mandal_id));

DROP POLICY IF EXISTS transactions_insert ON public.transactions;
DROP POLICY IF EXISTS transactions_update ON public.transactions;
DROP POLICY IF EXISTS transactions_delete ON public.transactions;

DROP POLICY IF EXISTS receipt_counters_select ON public.receipt_counters;
CREATE POLICY receipt_counters_select ON public.receipt_counters
  FOR SELECT TO authenticated
  USING (public.is_current_admin(mandal_id));

DROP POLICY IF EXISTS mandal_invitations_deny_all ON public.mandal_invitations;
CREATE POLICY mandal_invitations_deny_all ON public.mandal_invitations
  FOR ALL TO authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS monthly_archives_select ON public.monthly_archives;
CREATE POLICY monthly_archives_select ON public.monthly_archives
  FOR SELECT TO authenticated
  USING (public.is_current_member(mandal_id));

DROP POLICY IF EXISTS monthly_archives_insert ON public.monthly_archives;

DROP POLICY IF EXISTS admin_audit_log_select ON public.admin_audit_log;
DROP POLICY IF EXISTS admin_audit_log_orphan_select ON public.admin_audit_log;
CREATE POLICY admin_audit_log_select ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (mandal_id IS NOT NULL AND public.is_current_admin(mandal_id));

DROP POLICY IF EXISTS admin_audit_log_no_update ON public.admin_audit_log;
CREATE POLICY admin_audit_log_no_update ON public.admin_audit_log
  FOR UPDATE TO authenticated
  USING (false);

DROP POLICY IF EXISTS admin_audit_log_no_delete ON public.admin_audit_log;
CREATE POLICY admin_audit_log_no_delete ON public.admin_audit_log
  FOR DELETE TO authenticated
  USING (false);

DROP POLICY IF EXISTS admin_approvals_select ON public.admin_approvals;
CREATE POLICY admin_approvals_select ON public.admin_approvals
  FOR SELECT TO authenticated
  USING (mandal_id IS NOT NULL AND public.is_current_admin(mandal_id));

DROP POLICY IF EXISTS mandal_settings_select ON public.mandal_settings;
CREATE POLICY mandal_settings_select ON public.mandal_settings
  FOR SELECT TO authenticated
  USING (public.is_current_member(mandal_id));

DROP POLICY IF EXISTS mandal_directory_members_select ON public.mandal_directory_members;
CREATE POLICY mandal_directory_members_select ON public.mandal_directory_members
  FOR SELECT TO authenticated
  USING (public.is_current_member(mandal_id));

DROP POLICY IF EXISTS mandal_directory_members_insert ON public.mandal_directory_members;
CREATE POLICY mandal_directory_members_insert ON public.mandal_directory_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_current_admin(mandal_id)
    AND (created_by IS NULL OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS mandal_directory_members_update ON public.mandal_directory_members;
CREATE POLICY mandal_directory_members_update ON public.mandal_directory_members
  FOR UPDATE TO authenticated
  USING (public.is_current_admin(mandal_id))
  WITH CHECK (
    public.is_current_admin(mandal_id)
    AND (updated_by IS NULL OR updated_by = auth.uid())
  );

DROP POLICY IF EXISTS mandal_directory_members_delete ON public.mandal_directory_members;
CREATE POLICY mandal_directory_members_delete ON public.mandal_directory_members
  FOR DELETE TO authenticated
  USING (false);

-- Refresh realtime.messages policies conditionally using non-probing self helpers
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'realtime' AND tablename = 'messages') THEN
    ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS realtime_broadcast_subscribe ON realtime.messages;
    CREATE POLICY realtime_broadcast_subscribe ON realtime.messages
      FOR SELECT TO authenticated
      USING (
        public.is_current_member(
          (SELECT substring(realtime.topic() FROM '^mandal:([a-f0-9\-]{36})$'))::uuid
        )
      );

    DROP POLICY IF EXISTS realtime_broadcast_publish ON realtime.messages;
    CREATE POLICY realtime_broadcast_publish ON realtime.messages
      FOR INSERT TO authenticated
      WITH CHECK (
        public.is_current_admin(
          (SELECT substring(realtime.topic() FROM '^mandal:([a-f0-9\-]{36})$'))::uuid
        )
      );
  END IF;
END $$;

COMMIT;
