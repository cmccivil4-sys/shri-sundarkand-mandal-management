-- Prevent member invitations from reactivating privileged Mandal roles.
-- Source-only remediation for Issue #159. Do not apply to Production without
-- the separate migration approval and live-function reconciliation.

BEGIN;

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

  -- Invitation links are strictly member-only. Never trust a stored role value
  -- from an invitation row to grant or reactivate a privileged account.
  IF v_invite.role IS DISTINCT FROM 'member' THEN
    RAISE EXCEPTION 'Invalid invitation role: only member invitations may be accepted.';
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

  -- A member invitation must not reactivate or preserve any privileged or
  -- non-member Mandal role. Reactivation of Admin/Co-Admin accounts requires
  -- the separate administrator-controlled account-management workflow.
  IF FOUND AND v_existing.role IS DISTINCT FROM 'member' THEN
    RAISE EXCEPTION 'Cannot accept member invitation: an existing non-member role requires administrator-controlled reactivation.';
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
