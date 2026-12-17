-- 15_role_based_dashboard_access.sql
-- Admin and Co-Admin (sub_admin) retain full management access.
-- Ordinary members may access only their own account context and an aggregate-only dashboard.
-- No existing financial/member records are changed or deleted.

BEGIN;

-- Co-Admin is stored as sub_admin by the existing account-role workflow.
CREATE OR REPLACE FUNCTION public.is_current_admin(p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_mandal IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.mandal_members
      WHERE user_id = auth.uid()
        AND mandal_id = p_mandal
        AND role IN ('admin', 'sub_admin')
        AND is_active = true
    )
  END;
$function$;

CREATE OR REPLACE FUNCTION public.is_admin(p_user uuid, p_mandal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_user IS NULL OR p_mandal IS NULL
      OR p_user IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.mandal_members
      WHERE user_id = auth.uid()
        AND mandal_id = p_mandal
        AND role IN ('admin', 'sub_admin')
        AND is_active = true
    )
  END;
$function$;

-- Only Admin / Co-Admin may read ledger rows.
DROP POLICY IF EXISTS transactions_select ON public.transactions;
CREATE POLICY transactions_select ON public.transactions
  FOR SELECT TO authenticated
  USING (public.is_current_admin(mandal_id));

-- Only Admin / Co-Admin may read program details.
DROP POLICY IF EXISTS programs_select ON public.programs;
CREATE POLICY programs_select ON public.programs
  FOR SELECT TO authenticated
  USING (public.is_current_admin(mandal_id));

-- Only Admin / Co-Admin may read the member directory.
DROP POLICY IF EXISTS mandal_directory_members_select ON public.mandal_directory_members;
CREATE POLICY mandal_directory_members_select ON public.mandal_directory_members
  FOR SELECT TO authenticated
  USING (public.is_current_admin(mandal_id));

-- Restrict all Mandal configuration and identity rows to administrators.
DROP POLICY IF EXISTS mandal_settings_select ON public.mandal_settings;
CREATE POLICY mandal_settings_select ON public.mandal_settings
  FOR SELECT TO authenticated
  USING (public.is_current_admin(mandal_id));

DROP POLICY IF EXISTS mandals_select ON public.mandals;
CREATE POLICY mandals_select ON public.mandals
  FOR SELECT TO authenticated
  USING (public.is_current_admin(id));

DROP POLICY IF EXISTS monthly_archives_select ON public.monthly_archives;
CREATE POLICY monthly_archives_select ON public.monthly_archives
  FOR SELECT TO authenticated
  USING (public.is_current_admin(mandal_id));

-- A normal user can see only their own membership row.
-- Admins / Co-Admins can see all membership rows (admin UI also uses a guarded RPC).
DROP POLICY IF EXISTS mandal_members_select ON public.mandal_members;
CREATE POLICY mandal_members_select ON public.mandal_members
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_current_admin(mandal_id));

-- Profiles are private to the account owner and Mandal administrators.
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.mandal_members AS admin_member
      JOIN public.mandal_members AS target_member
        ON target_member.mandal_id = admin_member.mandal_id
      WHERE admin_member.user_id = (SELECT auth.uid())
        AND admin_member.is_active = true
        AND admin_member.role IN ('admin', 'sub_admin')
        AND target_member.user_id = profiles.id
        AND target_member.is_active = true
    )
  );

-- Disable the former member expense-submission RPC. Users are dashboard-only now.
REVOKE ALL ON FUNCTION public.submit_expense_for_approval(
  uuid, date, text, text, numeric, text, text, uuid, text, text, text, text
) FROM PUBLIC, anon, authenticated;

-- Safe dashboard endpoint: returns only aggregated totals, never transaction rows,
-- descriptions, payers, vendors, member details, or program names.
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

  v_current := public.get_mandal_financial_summary(p_mandal_id, v_current_month);
  v_lifetime := public.get_mandal_financial_summary(p_mandal_id, NULL);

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

COMMIT;
