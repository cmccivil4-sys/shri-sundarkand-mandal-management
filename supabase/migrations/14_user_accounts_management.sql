-- 14_user_accounts_management.sql
-- Adds a separate, Mandal-administered application account directory.
-- This migration is forward-only. Review and apply manually to STAGING first.
-- It does not alter mandal_directory_members or any financial records.

BEGIN;

-- The existing application supports one Mandal per deployment. User accounts
-- without a Mandal membership remain visible to that Mandal's account managers.
ALTER TABLE public.mandal_members
  DROP CONSTRAINT IF EXISTS mandal_members_role_check;

ALTER TABLE public.mandal_members
  ADD CONSTRAINT mandal_members_role_check
  CHECK (role IN ('admin', 'sub_admin', 'member'));

CREATE OR REPLACE FUNCTION public.is_current_user_account_manager(p_mandal_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_mandal_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.mandal_members mm
      WHERE mm.mandal_id = p_mandal_id
        AND mm.user_id = auth.uid()
        AND mm.is_active = true
        AND mm.role IN ('admin', 'sub_admin')
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_current_user_account_manager(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_account_manager(uuid) TO authenticated;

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

  -- Serialize role changes and last-Admin checks for this Mandal.
  PERFORM 1 FROM public.mandals WHERE id = p_mandal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal not found.';
  END IF;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM auth.users WHERE id = p_target_user_id;
  IF v_target_email IS NULL THEN
    RAISE EXCEPTION 'User account not found.';
  END IF;

  SELECT role, is_active INTO v_previous_role, v_target_active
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
    DELETE FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id;
  ELSE
    INSERT INTO public.mandal_members (mandal_id, user_id, role, is_active)
    VALUES (p_mandal_id, p_target_user_id, p_role, true)
    ON CONFLICT (mandal_id, user_id)
    DO UPDATE SET
      role = EXCLUDED.role,
      is_active = true,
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

REVOKE ALL ON FUNCTION public.set_mandal_user_account_role(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_mandal_user_account_role(uuid, uuid, text) TO authenticated;

COMMIT;
