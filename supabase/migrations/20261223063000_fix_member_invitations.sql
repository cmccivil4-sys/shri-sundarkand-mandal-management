-- 20261223063000_fix_member_invitations.sql
-- Removes the legacy 2-5 authorized member capacity block from invitation RPCs
-- so Admins can generate and members can accept invitation links consistently
-- with the 4-role User Accounts & Registration Approval workflow.
-- Preserves all Admin-only authorization, email verification, active-member,
-- duplicate-invite, token-hash uniqueness, and audit log safeguards.

BEGIN;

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

  PERFORM 1
  FROM public.mandals
  WHERE id = p_mandal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal not found.';
  END IF;

  -- Block inviting an email that already belongs to an active member of this Mandal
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

  PERFORM 1
  FROM public.mandals
  WHERE id = v_invite.mandal_id
  FOR UPDATE;

  SELECT * INTO v_existing
  FROM public.mandal_members
  WHERE mandal_id = v_invite.mandal_id AND user_id = auth.uid();

  IF FOUND AND v_existing.role = 'admin' AND v_invite.role = 'member' THEN
    RAISE EXCEPTION 'Cannot accept member invitation: caller is already an administrator.';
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

COMMIT;
