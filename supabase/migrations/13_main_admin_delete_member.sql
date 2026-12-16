-- 13_main_admin_delete_member.sql
-- Purpose: grant the Main Administrator (founding active admin of the Mandal)
-- full permission to permanently delete any access member (except themselves)
-- and any directory member, with server-side enforcement and audit logging.

BEGIN;

CREATE OR REPLACE FUNCTION public.is_main_admin(p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_mandal IS NULL THEN false
    ELSE auth.uid() = (
      SELECT mm.user_id
      FROM public.mandal_members AS mm
      WHERE mm.mandal_id = p_mandal
        AND mm.role = 'admin'
        AND mm.is_active = true
      ORDER BY mm.created_at ASC, mm.user_id ASC
      LIMIT 1
    )
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_main_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_main_admin(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_main_admin_user_id(p_mandal_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_member(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal member required.';
  END IF;

  RETURN (
    SELECT mm.user_id
    FROM public.mandal_members AS mm
    WHERE mm.mandal_id = p_mandal_id
      AND mm.role = 'admin'
      AND mm.is_active = true
    ORDER BY mm.created_at ASC, mm.user_id ASC
    LIMIT 1
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_main_admin_user_id(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_main_admin_user_id(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_mandal_access_member(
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
  v_target public.mandal_members%ROWTYPE;
  v_caller_email text;
  v_target_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_main_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only the main administrator may permanently delete Mandal access members.';
  END IF;

  IF p_target_user_id IS NULL OR p_target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Main administrator cannot delete their own account.';
  END IF;

  PERFORM 1 FROM public.mandals WHERE id = p_mandal_id FOR UPDATE;

  SELECT * INTO v_target
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id
    AND user_id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member record not found.';
  END IF;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM auth.users WHERE id = p_target_user_id;

  -- Close any pending role-change approvals involving the deleted user
  UPDATE public.admin_approvals
  SET status = 'WITHDRAWN',
      rejection_reason = 'Member deleted by main administrator',
      completed_at = now()
  WHERE mandal_id = p_mandal_id
    AND status = 'PENDING'
    AND (target_user_id = p_target_user_id OR requested_by = p_target_user_id);

  -- Clean up per-Mandal security PIN state for the removed member
  IF to_regclass('public.admin_security_pins') IS NOT NULL THEN
    DELETE FROM public.admin_security_pins
    WHERE mandal_id = p_mandal_id
      AND user_id = p_target_user_id;
  END IF;

  -- Remove Mandal membership (historical ledger and audit records stay intact)
  DELETE FROM public.mandal_members
  WHERE id = v_target.id;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    p_target_user_id,
    v_caller_email,
    v_target_email,
    'MEMBER_DELETED',
    jsonb_build_object(
      'previous_role', v_target.role,
      'was_active', v_target.is_active,
      'reason', NULLIF(btrim(p_reason), '')
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_mandal_access_member(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_mandal_access_member(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_mandal_directory_member(
  p_mandal_id uuid,
  p_member_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member public.mandal_directory_members%ROWTYPE;
  v_caller_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_main_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only the main administrator may permanently delete directory members.';
  END IF;

  IF p_member_id IS NULL THEN
    RAISE EXCEPTION 'Directory member ID is required.';
  END IF;

  SELECT * INTO v_member
  FROM public.mandal_directory_members
  WHERE id = p_member_id
    AND mandal_id = p_mandal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Directory member not found.';
  END IF;

  DELETE FROM public.mandal_directory_members
  WHERE id = v_member.id
    AND mandal_id = p_mandal_id;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    p_mandal_id,
    auth.uid(),
    v_caller_email,
    'DIRECTORY_MEMBER_DELETED',
    jsonb_build_object(
      'member_id', v_member.id,
      'name', v_member.name,
      'designation', v_member.designation,
      'reason', NULLIF(btrim(p_reason), '')
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_mandal_directory_member(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_mandal_directory_member(uuid, uuid, text) TO authenticated;

-- Allow Main Admin to delete directory members under RLS as well
GRANT DELETE ON public.mandal_directory_members TO authenticated;

DROP POLICY IF EXISTS mandal_directory_members_delete ON public.mandal_directory_members;
CREATE POLICY mandal_directory_members_delete ON public.mandal_directory_members
  FOR DELETE TO authenticated
  USING (public.is_main_admin(mandal_id));

COMMIT;
