-- Shared calendar feed for upcoming Mandal programs. Contains no financial or private member data.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_path_booking_program_events(
  p_from_date date,
  p_to_date date
)
RETURNS TABLE (
  id uuid,
  name text,
  event_date date,
  description text,
  abstract text,
  status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_mandal_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_from_date IS NULL OR p_to_date IS NULL
    OR p_to_date < p_from_date
    OR p_to_date > p_from_date + 90 THEN
    RAISE EXCEPTION 'Choose a valid calendar range of up to 90 days.';
  END IF;

  SELECT mm.mandal_id INTO v_mandal_id
  FROM public.mandal_members mm
  WHERE mm.user_id = v_user_id AND mm.is_active = true
  ORDER BY CASE mm.role WHEN 'admin' THEN 1 WHEN 'sub_admin' THEN 2 ELSE 3 END
  LIMIT 1;

  IF v_mandal_id IS NULL THEN
    SELECT rar.mandal_id INTO v_mandal_id
    FROM public.registration_approval_requests rar
    WHERE rar.user_id = v_user_id
      AND (rar.status = 'APPROVED'
        OR (rar.status = 'WITHDRAWN' AND rar.rejection_reason = 'Account designation changed to user'))
      AND NOT EXISTS (
        SELECT 1 FROM public.mandal_members mm WHERE mm.user_id = v_user_id
      )
    ORDER BY rar.reviewed_at DESC NULLS LAST, rar.requested_at DESC
    LIMIT 1;
  END IF;

  IF v_mandal_id IS NULL OR NOT public.is_current_user_program_reader(v_mandal_id) THEN
    RAISE EXCEPTION 'Approved Mandal access is required.';
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.date, p.description, p.abstract, p.status
  FROM public.programs p
  WHERE p.mandal_id = v_mandal_id
    AND p.date BETWEEN p_from_date AND p_to_date
    AND p.status IN ('PLANNED', 'ONGOING')
  ORDER BY p.date, p.name;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_path_booking_program_events(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_path_booking_program_events(date, date) TO authenticated;

-- Keep the dashboard security-definer endpoint authenticated-only.
REVOKE ALL ON FUNCTION public.get_dashboard_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_overview() TO authenticated;

COMMIT;
