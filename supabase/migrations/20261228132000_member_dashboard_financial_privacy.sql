-- User role may view Dashboard content and upcoming programs, but never financial aggregates.
-- Calendar RPC exposes only slot date/time and availability, never another family's booking details.

CREATE OR REPLACE FUNCTION public.get_dashboard_overview_unredacted()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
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
      AND (rar.status = 'APPROVED'
        OR (rar.status = 'WITHDRAWN' AND rar.rejection_reason = 'Account designation changed to user'))
      AND NOT EXISTS (
        SELECT 1 FROM public.mandal_members mm WHERE mm.user_id = v_user_id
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

  -- User role receives no income/expense values, including regular and program totals.
  IF v_role IN ('user', 'member') THEN
    RETURN jsonb_build_object(
      'mandalId', v_mandal_id,
      'role', v_role,
      'mandalName', COALESCE(v_mandal_name, 'श्री सुंदरकांड मंडळ'),
      'currencySymbol', COALESCE(v_currency, '₹'),
      'financialsHidden', true,
      'upcomingEvents',
        COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', p.id, 'name', p.name, 'date', p.date,
              'description', p.description, 'abstract', p.abstract,
              'imageUrl', p.image_url, 'status', p.status
            ) ORDER BY p.date ASC
          )
          FROM public.programs p
          WHERE p.mandal_id = v_mandal_id
            AND (p.status = 'ONGOING' OR (p.status = 'PLANNED' AND p.date >= CURRENT_DATE))
        ), '[]'::jsonb)
    );
  END IF;

  SELECT jsonb_build_object(
    'mandalId', v_mandal_id,
    'role', v_role,
    'mandalName', COALESCE(v_mandal_name, 'श्री सुंदरकांड मंडळ'),
    'currencySymbol', COALESCE(v_currency, '₹'),
    'month', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.approval_status = 'APPROVED'
          AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.approval_status = 'APPROVED'
          AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0)
    ),
    'lifetime', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND t.approval_status = 'APPROVED'
          AND NOT COALESCE(t.cancelled, false)
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND t.approval_status = 'APPROVED'
          AND NOT COALESCE(t.cancelled, false)
      ), 0)
    ),
    'monthRegular', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME' AND COALESCE(t.scope, 'REGULAR') = 'REGULAR'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start AND t.date < v_next_month_start
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND COALESCE(t.scope, 'REGULAR') = 'REGULAR'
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
        WHERE t.tx_type = 'INCOME' AND COALESCE(t.scope, 'REGULAR') = 'REGULAR'
          AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE' AND COALESCE(t.scope, 'REGULAR') = 'REGULAR'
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
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', p.id, 'name', p.name, 'date', p.date,
          'description', p.description, 'abstract', p.abstract,
          'imageUrl', p.image_url, 'status', p.status
        ) ORDER BY p.date ASC
      )
      FROM public.programs p
      WHERE p.mandal_id = v_mandal_id
        AND (p.status = 'ONGOING' OR (p.status = 'PLANNED' AND p.date >= CURRENT_DATE))
    ), '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_path_booking_calendar(
  p_from_date date,
  p_to_date date
)
RETURNS TABLE (
  service_date date,
  start_time time without time zone,
  end_time time without time zone,
  availability text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_mandal_id uuid;
  v_buffer integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_from_date IS NULL OR p_to_date IS NULL
    OR p_to_date < p_from_date
    OR p_to_date > p_from_date + 90 THEN
    RAISE EXCEPTION 'Choose a valid calendar range of up to 90 days.';
  END IF;

  SELECT mm.mandal_id
  INTO v_mandal_id
  FROM public.mandal_members mm
  WHERE mm.user_id = v_user_id AND mm.is_active = true
  ORDER BY CASE mm.role WHEN 'admin' THEN 1 WHEN 'sub_admin' THEN 2 ELSE 3 END
  LIMIT 1;

  IF v_mandal_id IS NULL THEN
    SELECT rar.mandal_id
    INTO v_mandal_id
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

  SELECT COALESCE(s.travel_buffer_minutes, 0)
  INTO v_buffer
  FROM public.path_booking_settings s
  WHERE s.mandal_id = v_mandal_id;
  v_buffer := COALESCE(v_buffer, 0);

  RETURN QUERY
  SELECT
    s.service_date,
    s.start_time,
    s.end_time,
    CASE WHEN EXISTS (
      SELECT 1
      FROM public.path_bookings b
      JOIN public.path_booking_slots bs
        ON bs.id = b.slot_id AND bs.mandal_id = b.mandal_id
      WHERE b.mandal_id = v_mandal_id
        AND b.status IN ('APPROVED', 'RESCHEDULED')
        AND tstzrange(
          ((bs.service_date + bs.start_time) AT TIME ZONE 'Asia/Kolkata') - make_interval(mins => v_buffer),
          ((bs.service_date + bs.end_time) AT TIME ZONE 'Asia/Kolkata') + make_interval(mins => v_buffer),
          '[)'
        ) && tstzrange(
          ((s.service_date + s.start_time) AT TIME ZONE 'Asia/Kolkata') - make_interval(mins => v_buffer),
          ((s.service_date + s.end_time) AT TIME ZONE 'Asia/Kolkata') + make_interval(mins => v_buffer),
          '[)'
        )
    ) THEN 'BOOKED' ELSE 'AVAILABLE' END
  FROM public.path_booking_slots s
  WHERE s.mandal_id = v_mandal_id
    AND s.is_active = true
    AND s.service_date BETWEEN p_from_date AND p_to_date
  ORDER BY s.service_date, s.start_time;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_path_booking_calendar(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_path_booking_calendar(date, date) TO authenticated;


-- Member accounts now use the same non-financial dashboard as User accounts.
-- Disable the previous aggregate-only member endpoint to prevent direct RPC access.
DO $migration$
BEGIN
  IF to_regprocedure('public.get_member_dashboard_summary(uuid)') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.get_member_dashboard_summary(uuid) FROM PUBLIC, anon, authenticated';
  END IF;
END $migration$;
