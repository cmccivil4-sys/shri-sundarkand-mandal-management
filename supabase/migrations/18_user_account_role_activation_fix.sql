-- 18_user_account_role_activation_fix.sql
-- Production fix for registration approval and User Account designation changes.
-- Grants the Edge Function only the membership write privileges needed for upsert.
-- Adds the missing authenticated Admin/Sub-Admin role-management RPC.

BEGIN;

GRANT SELECT, INSERT, UPDATE ON TABLE public.mandal_members TO service_role;

CREATE OR REPLACE FUNCTION public.set_mandal_user_account_role(
  p_mandal_id uuid,
  p_target_user_id uuid,
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_email text;
  v_target_email text;
  v_previous_role text;
  v_target_active boolean := false;
  v_active_admin_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_current_user_account_manager(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Admin or Sub-Admin required.';
  END IF;

  IF p_target_user_id IS NULL OR p_target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own account designation.';
  END IF;

  IF p_role IS NULL OR p_role NOT IN ('user', 'member', 'sub_admin', 'admin') THEN
    RAISE EXCEPTION 'Invalid designation.';
  END IF;

  PERFORM 1 FROM public.mandals WHERE id = p_mandal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal not found.';
  END IF;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM auth.users WHERE id = p_target_user_id;
  IF v_target_email IS NULL THEN
    RAISE EXCEPTION 'User account not found.';
  END IF;

  SELECT role, is_active
    INTO v_previous_role, v_target_active
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id
  FOR UPDATE;

  IF v_previous_role = 'admin' AND v_target_active = true AND p_role <> 'admin' THEN
    SELECT count(*) INTO v_active_admin_count
    FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND role = 'admin' AND is_active = true;

    IF v_active_admin_count <= 1 THEN
      RAISE EXCEPTION 'The last active Admin cannot be demoted.';
    END IF;
  END IF;

  IF p_role = 'user' THEN
    UPDATE public.registration_approval_requests
    SET status = 'WITHDRAWN',
        rejection_reason = 'Account designation changed to user',
        reviewed_at = now(),
        reviewed_by = auth.uid()
    WHERE mandal_id = p_mandal_id
      AND user_id = p_target_user_id
      AND status = 'PENDING';

    DELETE FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id;
  ELSE
    INSERT INTO public.mandal_members (
      mandal_id, user_id, role, is_active,
      deactivated_at, deactivated_by, deactivation_reason
    )
    VALUES (p_mandal_id, p_target_user_id, p_role, true, NULL, NULL, NULL)
    ON CONFLICT (mandal_id, user_id)
    DO UPDATE SET
      role = EXCLUDED.role,
      is_active = true,
      deactivated_at = NULL,
      deactivated_by = NULL,
      deactivation_reason = NULL,
      updated_at = now();
  END IF;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    p_mandal_id, auth.uid(), p_target_user_id, v_actor_email, v_target_email,
    'USER_ACCOUNT_ROLE_CHANGED',
    jsonb_build_object(
      'previous_role', COALESCE(v_previous_role, 'user'),
      'new_role', p_role
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_mandal_user_account_role(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_mandal_user_account_role(uuid, uuid, text)
  TO authenticated;

COMMIT;
