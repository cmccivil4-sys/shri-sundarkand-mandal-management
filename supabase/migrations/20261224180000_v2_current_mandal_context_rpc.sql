-- Version 2.0 Part 1F: shared current-Mandal context for Admin, Co-Admin, Member and approved User.
CREATE OR REPLACE FUNCTION public.get_current_mandal_context()
RETURNS TABLE (mandal_id uuid, role text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  RETURN QUERY
  SELECT mm.mandal_id, mm.role::text
  FROM public.mandal_members mm
  WHERE mm.user_id = v_user_id AND mm.is_active = true
  ORDER BY CASE mm.role WHEN 'admin' THEN 1 WHEN 'sub_admin' THEN 2 ELSE 3 END
  LIMIT 1;

  IF FOUND THEN RETURN; END IF;

  IF EXISTS (
    SELECT 1 FROM public.mandal_members mm WHERE mm.user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'Mandal membership is inactive.';
  END IF;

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
  ORDER BY rar.reviewed_at DESC NULLS LAST, rar.requested_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal access is not approved for this account.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_current_mandal_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_current_mandal_context() TO authenticated;
