-- 15_user_accounts_service_role_permissions.sql
-- Grant only the table privileges required by the server-side account manager.
-- service_role bypasses RLS; explicit SQL privileges are still required.
BEGIN;

GRANT SELECT ON TABLE public.mandal_members TO service_role;
GRANT SELECT ON TABLE public.mandals TO service_role;
GRANT SELECT ON TABLE public.profiles TO service_role;
GRANT INSERT ON TABLE public.admin_audit_log TO service_role;

COMMIT;
