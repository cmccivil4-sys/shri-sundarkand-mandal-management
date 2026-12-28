-- Shared V2 manager authorization helper.
-- This alias is required by V2 RLS policies and centralizes Admin/Co-Admin semantics.
CREATE OR REPLACE FUNCTION public.is_current_user_account_manager(p_mandal_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.is_current_admin(p_mandal_id);
$function$;

REVOKE ALL ON FUNCTION public.is_current_user_account_manager(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_account_manager(uuid) TO authenticated;
