-- Resolve the active Mandal context for active members and approved User accounts.
-- User designation intentionally has no mandal_members row; do not expose request data.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_current_mandal_access_context()
RETURNS TABLE (mandal_id uuid, role text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_mandal_id uuid;
  v_role text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT mm.mandal_id, mm.role
  INTO v_mandal_id, v_role
  FROM public.mandal_members mm
  WHERE mm.user_id = v_user_id
    AND mm.is_active = true
    AND mm.role IN ('admin', 'sub_admin', 'member')
  ORDER BY CASE mm.role
    WHEN 'admin' THEN 1
    WHEN 'sub_admin' THEN 2
    WHEN 'member' THEN 3
    ELSE 4
  END
  LIMIT 1;

  IF v_mandal_id IS NOT NULL THEN
    RETURN QUERY SELECT v_mandal_id, v_role;
    RETURN;
  END IF;

  -- A User account has no active or inactive membership mapping. Only an
  -- approved request, or the exact withdrawn state produced by designation
  -- change to User, can grant the non-financial Mandal context.
  RETURN QUERY
  SELECT rar.mandal_id, 'user'::text
  FROM public.registration_approval_requests rar
  WHERE rar.user_id = v_user_id
    AND (
      rar.status = 'APPROVED'
      OR (
        rar.status = 'WITHDRAWN'
        AND rar.rejection_reason = 'Account designation changed to user'
      )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.mandal_members mm
      WHERE mm.user_id = v_user_id
    )
  ORDER BY rar.reviewed_at DESC NULLS LAST, rar.requested_at DESC
  LIMIT 1;

END;
$function$;

REVOKE ALL ON FUNCTION public.get_current_mandal_access_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_current_mandal_access_context() TO authenticated;

COMMIT;