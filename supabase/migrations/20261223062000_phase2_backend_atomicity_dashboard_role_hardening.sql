-- Phase 2 backend hardening:
-- - make registration approval/rejection atomic
-- - enforce least-privilege account designation changes
-- - correct current-month totals and include ongoing past-date events
-- - keep dashboard access limited to approved accounts
BEGIN;

GRANT SELECT, INSERT, UPDATE ON public.mandal_members TO service_role;
GRANT SELECT, UPDATE ON public.registration_approval_requests TO service_role;
GRANT INSERT ON public.admin_audit_log TO service_role;

CREATE OR REPLACE FUNCTION public.set_mandal_user_account_role(
  p_mandal_id uuid,
  p_target_user_id uuid,
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_target_email text;
  v_actor_role text;
  v_previous_role text;
  v_target_active boolean := false;
  v_active_admin_count integer;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_mandal_id IS NULL OR p_target_user_id IS NULL OR p_target_user_id = v_actor_id THEN
    RAISE EXCEPTION 'A valid different target account is required.';
  END IF;

  IF p_role IS NULL OR p_role NOT IN ('user', 'member', 'sub_admin', 'admin') THEN
    RAISE EXCEPTION 'Invalid designation.';
  END IF;

  PERFORM 1 FROM public.mandals WHERE id = p_mandal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal not found.';
  END IF;

  SELECT mm.role
    INTO v_actor_role
  FROM public.mandal_members mm
  WHERE mm.mandal_id = p_mandal_id
    AND mm.user_id = v_actor_id
    AND mm.is_active = true
    AND mm.role IN ('admin', 'sub_admin')
  FOR UPDATE;

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Access denied: active Admin or Co-Admin required.';
  END IF;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor_id;
  SELECT u.email INTO v_target_email FROM auth.users u WHERE u.id = p_target_user_id;
  IF v_target_email IS NULL THEN
    RAISE EXCEPTION 'User account not found.';
  END IF;

  SELECT mm.role, mm.is_active
    INTO v_previous_role, v_target_active
  FROM public.mandal_members mm
  WHERE mm.mandal_id = p_mandal_id AND mm.user_id = p_target_user_id
  FOR UPDATE;

  -- Co-Admins can manage ordinary Member/User accounts, but cannot grant,
  -- modify, or remove Admin/Co-Admin privileges.
  IF v_actor_role = 'sub_admin'
     AND (p_role IN ('admin', 'sub_admin') OR v_previous_role IN ('admin', 'sub_admin')) THEN
    RAISE EXCEPTION 'Only the Admin can change Admin or Co-Admin designations.';
  END IF;

  IF v_previous_role = 'admin' AND v_target_active = true AND p_role <> 'admin' THEN
    SELECT count(*) INTO v_active_admin_count
    FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND role = 'admin' AND is_active = true;

    IF v_active_admin_count <= 1 THEN
      RAISE EXCEPTION 'The last active Admin cannot be demoted.';
    END IF;
  END IF;

  IF p_role = 'user' THEN
    UPDATE public.registration_approval_requests
    SET status = 'WITHDRAWN',
        rejection_reason = 'Account designation changed to user',
        reviewed_at = now(),
        reviewed_by = v_actor_id,
        assigned_role = NULL
    WHERE mandal_id = p_mandal_id
      AND user_id = p_target_user_id
      AND status = 'PENDING';

    DELETE FROM public.mandal_members
    WHERE mandal_id = p_mandal_id AND user_id = p_target_user_id;
  ELSE
    INSERT INTO public.mandal_members (
      mandal_id, user_id, role, is_active,
      deactivated_at, deactivated_by, deactivation_reason
    )
    VALUES (p_mandal_id, p_target_user_id, p_role, true, NULL, NULL, NULL)
    ON CONFLICT (mandal_id, user_id)
    DO UPDATE SET
      role = EXCLUDED.role,
      is_active = true,
      deactivated_at = NULL,
      deactivated_by = NULL,
      deactivation_reason = NULL,
      updated_at = now();

    UPDATE public.registration_approval_requests
    SET status = 'APPROVED',
        assigned_role = p_role,
        reviewed_at = now(),
        reviewed_by = v_actor_id,
        rejection_reason = NULL
    WHERE mandal_id = p_mandal_id
      AND user_id = p_target_user_id
      AND status = 'PENDING';
  END IF;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    p_mandal_id, v_actor_id, p_target_user_id, v_actor_email, v_target_email,
    'USER_ACCOUNT_ROLE_CHANGED',
    jsonb_build_object(
      'previous_role', COALESCE(v_previous_role, 'user'),
      'new_role', p_role
    )
  );

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_mandal_user_account_role(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_mandal_user_account_role(uuid, uuid, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.decide_registration_request_atomic(
  p_mandal_id uuid,
  p_actor_user_id uuid,
  p_target_user_id uuid,
  p_decision text,
  p_role text,
  p_actor_email text,
  p_target_email text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_role text;
  v_request_id uuid;
  v_request_email text;
  v_target_email text;
  v_email_confirmed_at timestamptz;
  v_previous_role text;
  v_previous_active boolean := false;
  v_active_admin_count integer;
  v_rows_updated integer;
  v_final_status text;
BEGIN
  IF p_mandal_id IS NULL OR p_actor_user_id IS NULL OR p_target_user_id IS NULL
     OR p_actor_user_id = p_target_user_id THEN
    RAISE EXCEPTION 'A valid Mandal, actor, and different target account are required.';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid approval decision.';
  END IF;

  IF p_decision = 'approve' AND p_role NOT IN ('member', 'sub_admin', 'admin') THEN
    RAISE EXCEPTION 'Choose a valid designation before approval.';
  END IF;

  PERFORM 1 FROM public.mandals WHERE id = p_mandal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal not found.';
  END IF;

  SELECT mm.role INTO v_actor_role
  FROM public.mandal_members mm
  WHERE mm.mandal_id = p_mandal_id
    AND mm.user_id = p_actor_user_id
    AND mm.is_active = true
    AND mm.role IN ('admin', 'sub_admin')
  FOR UPDATE;

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Access denied: active Admin or Co-Admin required.';
  END IF;

  IF v_actor_role = 'sub_admin' AND p_decision = 'approve' AND p_role <> 'member' THEN
    RAISE EXCEPTION 'Only the Admin can approve an Admin or Co-Admin designation.';
  END IF;

  SELECT rar.id, rar.email
    INTO v_request_id, v_request_email
  FROM public.registration_approval_requests rar
  WHERE rar.mandal_id = p_mandal_id
    AND rar.user_id = p_target_user_id
    AND rar.status = 'PENDING'
  FOR UPDATE;

  IF v_request_id IS NULL THEN
    RAISE EXCEPTION 'Pending registration request not found.';
  END IF;

  IF p_decision = 'approve' THEN
    SELECT u.email, u.email_confirmed_at
      INTO v_target_email, v_email_confirmed_at
    FROM auth.users u
    WHERE u.id = p_target_user_id
    FOR UPDATE;

    IF NOT FOUND OR v_email_confirmed_at IS NULL THEN
      RAISE EXCEPTION 'The user email must be verified before approval.';
    END IF;

    SELECT mm.role, mm.is_active
      INTO v_previous_role, v_previous_active
    FROM public.mandal_members mm
    WHERE mm.mandal_id = p_mandal_id AND mm.user_id = p_target_user_id
    FOR UPDATE;

    IF v_actor_role = 'sub_admin' AND v_previous_role IN ('admin', 'sub_admin') THEN
      RAISE EXCEPTION 'Only the Admin can modify an Admin or Co-Admin account.';
    END IF;

    IF v_previous_role = 'admin' AND v_previous_active = true AND p_role <> 'admin' THEN
      SELECT count(*) INTO v_active_admin_count
      FROM public.mandal_members
      WHERE mandal_id = p_mandal_id AND role = 'admin' AND is_active = true;
      IF v_active_admin_count <= 1 THEN
        RAISE EXCEPTION 'The last active Admin cannot be demoted.';
      END IF;
    END IF;

    INSERT INTO public.mandal_members (
      mandal_id, user_id, role, is_active,
      deactivated_at, deactivated_by, deactivation_reason
    )
    VALUES (p_mandal_id, p_target_user_id, p_role, true, NULL, NULL, NULL)
    ON CONFLICT (mandal_id, user_id)
    DO UPDATE SET
      role = EXCLUDED.role,
      is_active = true,
      deactivated_at = NULL,
      deactivated_by = NULL,
      deactivation_reason = NULL,
      updated_at = now();

    v_final_status := 'APPROVED';
  ELSE
    v_target_email := COALESCE(NULLIF(p_target_email, ''), v_request_email);
    v_final_status := 'REJECTED';
  END IF;

  UPDATE public.registration_approval_requests
  SET status = v_final_status,
      reviewed_at = now(),
      reviewed_by = p_actor_user_id,
      assigned_role = CASE WHEN p_decision = 'approve' THEN p_role ELSE NULL END,
      rejection_reason = CASE WHEN p_decision = 'reject' THEN 'Rejected by Mandal administrator' ELSE NULL END
  WHERE id = v_request_id AND status = 'PENDING';

  GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
  IF v_rows_updated <> 1 THEN
    RAISE EXCEPTION 'Registration request changed while the decision was being saved.';
  END IF;

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, target_user_id, actor_email, target_email, action, details
  ) VALUES (
    p_mandal_id, p_actor_user_id, p_target_user_id, p_actor_email,
    COALESCE(NULLIF(p_target_email, ''), v_target_email, v_request_email),
    CASE WHEN p_decision = 'approve' THEN 'USER_REGISTRATION_APPROVED' ELSE 'USER_REGISTRATION_REJECTED' END,
    jsonb_build_object('assigned_role', CASE WHEN p_decision = 'approve' THEN p_role ELSE NULL END)
  );

  RETURN jsonb_build_object('success', true, 'status', v_final_status);
END;
$function$;

REVOKE ALL ON FUNCTION public.decide_registration_request_atomic(uuid, uuid, uuid, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decide_registration_request_atomic(uuid, uuid, uuid, text, text, text, text)
  TO service_role;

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
        WHERE t.tx_type = 'INCOME'
          AND t.approval_status = 'APPROVED'
          AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start
          AND t.date < v_next_month_start
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE'
          AND t.approval_status = 'APPROVED'
          AND NOT COALESCE(t.cancelled, false)
          AND t.date >= v_month_start
          AND t.date < v_next_month_start
      ), 0)
    ),
    'lifetime', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'INCOME'
          AND t.approval_status = 'APPROVED'
          AND NOT COALESCE(t.cancelled, false)
      ), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (
        WHERE t.tx_type = 'EXPENSE'
          AND t.approval_status = 'APPROVED'
          AND NOT COALESCE(t.cancelled, false)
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
