-- 16_user_accounts_hardening.sql
-- Hardens User Account deletion and role transitions on STAGING first:
-- 1. Allows auth.users deletion even when the removed admin previously created
--    mandal_backup_runs manifests (preserves backup manifests with created_by = NULL).
-- 2. Clears stale deactivation metadata when set_mandal_user_account_role()
--    assigns/reactivates an active designation, and withdraws stale pending approvals
--    when demoting an account to 'user'.

BEGIN;

DO $$
DECLARE
  v_fk_name name;
BEGIN
  IF to_regclass('public.mandal_backup_runs') IS NOT NULL THEN
    FOR v_fk_name IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid
       AND a.attnum = ANY(c.conkey)
      WHERE c.conrelid = to_regclass('public.mandal_backup_runs')
        AND c.contype = 'f'
        AND c.confrelid = to_regclass('auth.users')
        AND a.attname = 'created_by'
    LOOP
      EXECUTE format('ALTER TABLE public.mandal_backup_runs DROP CONSTRAINT %I', v_fk_name);
    END LOOP;

    ALTER TABLE public.mandal_backup_runs
      ALTER COLUMN created_by DROP NOT NULL;

    ALTER TABLE public.mandal_backup_runs
      ADD CONSTRAINT mandal_backup_runs_created_by_fkey
      FOREIGN KEY (created_by)
      REFERENCES auth.users(id)
      ON DELETE SET NULL;
  END IF;
END $$;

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
    UPDATE public.admin_approvals
    SET status = 'WITHDRAWN',
        rejection_reason = 'Account designation changed to user',
        completed_at = now()
    WHERE mandal_id = p_mandal_id
      AND status = 'PENDING'
      AND (target_user_id = p_target_user_id OR requested_by = p_target_user_id);

    DELETE FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id;
  ELSE
    INSERT INTO public.mandal_members (mandal_id, user_id, role, is_active)
    VALUES (p_mandal_id, p_target_user_id, p_role, true)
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

REVOKE ALL ON FUNCTION public.set_mandal_user_account_role(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_mandal_user_account_role(uuid, uuid, text) TO authenticated;

COMMIT;
