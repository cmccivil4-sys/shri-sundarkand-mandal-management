-- 16_dashboard_rpc_minimal_payload.sql
-- Narrow the member dashboard payload and remove direct access to the broader
-- financial summary RPC. Admin-only helper access is preserved.
BEGIN;

REVOKE ALL ON FUNCTION public.get_mandal_financial_summary(uuid, text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_member_dashboard_summary(p_mandal_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_mandal_name text;
  v_currency_symbol text;
  v_current_month text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM');
  v_current_full jsonb;
  v_lifetime_full jsonb;
  v_current jsonb;
  v_lifetime jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_member(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal membership required.';
  END IF;

  SELECT m.name, COALESCE(s.currency_symbol, '₹')
    INTO v_mandal_name, v_currency_symbol
  FROM public.mandals AS m
  LEFT JOIN public.mandal_settings AS s ON s.mandal_id = m.id
  WHERE m.id = p_mandal_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal not found.';
  END IF;

  v_current_full := public.get_mandal_financial_summary(p_mandal_id, v_current_month);
  v_lifetime_full := public.get_mandal_financial_summary(p_mandal_id, NULL);

  v_current := jsonb_build_object(
    'regular_income', v_current_full -> 'regular_income',
    'regular_expense', v_current_full -> 'regular_expense',
    'program_income', v_current_full -> 'program_income',
    'program_expense', v_current_full -> 'program_expense'
  );
  v_lifetime := jsonb_build_object(
    'regular_income', v_lifetime_full -> 'regular_income',
    'regular_expense', v_lifetime_full -> 'regular_expense',
    'program_income', v_lifetime_full -> 'program_income',
    'program_expense', v_lifetime_full -> 'program_expense'
  );

  RETURN jsonb_build_object(
    'mandal_name', v_mandal_name,
    'currency_symbol', v_currency_symbol,
    'current_month', v_current_month,
    'current_summary', v_current,
    'lifetime_summary', v_lifetime
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_member_dashboard_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_member_dashboard_summary(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_main_admin_user_id(p_mandal_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Admin or Co-Admin required.';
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
$function$;

COMMIT;
