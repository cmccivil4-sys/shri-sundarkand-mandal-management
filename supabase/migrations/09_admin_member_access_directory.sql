-- 09_admin_member_access_directory.sql
-- Purpose: expose a minimal, administrator-only view of authenticated Mandal members.
-- This RPC never exposes auth.users directly to browser roles and enforces admin scope internally.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_admin_mandal_members(p_mandal_id uuid)
RETURNS TABLE (
  user_id uuid,
  role text,
  is_active boolean,
  full_name text,
  email text,
  created_at timestamptz,
  deactivated_at timestamptz,
  deactivation_reason text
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

  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only administrators may view Mandal access members.';
  END IF;

  RETURN QUERY
  SELECT
    mm.user_id,
    mm.role,
    mm.is_active,
    p.full_name,
    u.email::text,
    mm.created_at,
    mm.deactivated_at,
    mm.deactivation_reason
  FROM public.mandal_members AS mm
  JOIN auth.users AS u ON u.id = mm.user_id
  LEFT JOIN public.profiles AS p ON p.id = mm.user_id
  WHERE mm.mandal_id = p_mandal_id
  ORDER BY mm.created_at ASC, mm.user_id ASC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_admin_mandal_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_mandal_members(uuid) TO authenticated;

COMMIT;
