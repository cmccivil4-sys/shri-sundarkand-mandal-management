-- 08_revoke_direct_execute_on_trigger_functions.sql
-- Trigger and event-trigger functions are invoked by PostgreSQL through their
-- registered triggers. They are not application RPC endpoints and must not be
-- directly callable through the Supabase API.
BEGIN;

REVOKE ALL ON FUNCTION public.enforce_created_by() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_audit_log_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_scoped_ownership_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_transaction_immutable_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

COMMIT;
