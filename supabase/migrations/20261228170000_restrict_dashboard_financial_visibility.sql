-- Restrict Dashboard financial aggregates to Admin and Co-Admin.
-- Keep the existing event/dashboard payload while withholding all financial
-- aggregate keys from Member and User accounts at the database boundary.
BEGIN;

DO $migration$
BEGIN
  IF to_regprocedure('public.get_dashboard_overview()') IS NULL THEN
    RAISE EXCEPTION 'Expected public.get_dashboard_overview() to exist before applying role redaction.';
  END IF;

  IF to_regprocedure('public.get_dashboard_overview_unredacted()') IS NULL THEN
    ALTER FUNCTION public.get_dashboard_overview()
      RENAME TO get_dashboard_overview_unredacted;
  END IF;
END;
$migration$;

REVOKE ALL ON FUNCTION public.get_dashboard_overview_unredacted() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_result jsonb;
  v_role text;
BEGIN
  v_result := public.get_dashboard_overview_unredacted();
  v_role := v_result ->> 'role';

  IF v_role IS DISTINCT FROM 'admin' AND v_role IS DISTINCT FROM 'sub_admin' THEN
    v_result := v_result - ARRAY[
      'month',
      'lifetime',
      'monthRegular',
      'monthProgram',
      'lifetimeRegular',
      'lifetimeProgram'
    ]::text[];
  END IF;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_dashboard_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_overview() TO authenticated;

COMMIT;
