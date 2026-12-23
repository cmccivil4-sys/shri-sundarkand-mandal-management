-- Split Dashboard financial aggregates by accounting scope without exposing transaction rows.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_mandal_id uuid;
  v_role text;
  v_currency text;
  v_mandal_name text;
  v_result jsonb;
  v_month_start date := date_trunc('month', CURRENT_DATE)::date;
  v_next_month_start date := (date_trunc('month', CURRENT_DATE) + interval '1 month')::date;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT mm.mandal_id, mm.role
    INTO v_mandal_id, v_role
  FROM public.mandal_members mm
  WHERE mm.user_id = v_user_id AND mm.is_active = true
  ORDER BY CASE mm.role WHEN 'admin' THEN 1 WHEN 'sub_admin' THEN 2 ELSE 3 END
  LIMIT 1;

  IF v_mandal_id IS NULL THEN
    SELECT rar.mandal_id, 'user'
      INTO v_mandal_id, v_role
    FROM public.registration_approval_requests rar
    WHERE rar.user_id = v_user_id
      AND (
        rar.status = 'APPROVED'
        OR (rar.status = 'WITHDRAWN' AND rar.rejection_reason = 'Account designation changed to user')
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.mandal_members mm
        WHERE mm.user_id = v_user_id
      )
    ORDER BY rar.reviewed_at DESC NULLS LAST, rar.requested_at DESC
    LIMIT 1;
  END IF;

  IF v_mandal_id IS NULL THEN
    RAISE EXCEPTION 'Dashboard access is not approved for this account.';
  END IF;

  SELECT COALESCE(ms.currency_symbol, '₹'), COALESCE(ms.mandal_name, 'श्री सुंदरकांड मंडळ')
    INTO v_currency, v_mandal_name
  FROM public.mandal_settings ms
  WHERE ms.mandal_id = v_mandal_id;

  SELECT jsonb_build_object(
    'mandalId', v_mandal_id,
    'role', v_role,
    'mandalName', COALESCE(v_mandal_name, 'श्री सुंदरकांड मंडळ'),
    'currencySymbol', COALESCE(v_currency, '₹'),
    'month', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.scope = 'REGULAR'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0) + COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.scope = 'PROGRAM'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.scope = 'REGULAR'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0) + COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.scope = 'PROGRAM'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0)
    ),
    'lifetime', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
      ), 0)
    ),
    'monthRegular', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.scope = 'REGULAR'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.scope = 'REGULAR'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0)
    ),
    'monthProgram', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.scope = 'PROGRAM'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.scope = 'PROGRAM'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0)
    ),
    'lifetimeRegular', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.scope = 'REGULAR'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.scope = 'REGULAR'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
      ), 0)
    ),
    'lifetimeProgram', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.scope = 'PROGRAM'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.scope = 'PROGRAM'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
      ), 0)
    )
  )
  INTO v_result
  FROM public.transactions t
  WHERE t.mandal_id = v_mandal_id;

  RETURN v_result || jsonb_build_object(
    'upcomingEvents',
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'date', p.date,
        'description', p.description,
        'abstract', p.abstract,
        'imageUrl', p.image_url,
        'status', p.status
      ) ORDER BY p.date ASC)
      FROM public.programs p
      WHERE p.mandal_id = v_mandal_id
        AND (
          p.status = 'ONGOING'
          OR (p.status = 'PLANNED' AND p.date >= CURRENT_DATE)
        )
    ), '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_dashboard_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_overview() TO authenticated;

COMMIT;
