-- Phase 1 follow-up: internal PIN helpers must not be exposed as RPC endpoints.
-- They are invoked internally by protected RPCs and the trusted service-role Edge Function.
BEGIN;

REVOKE ALL ON FUNCTION public.enforce_recent_pin_before_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_recent_user_pin(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_recent_user_pin(uuid, uuid) TO service_role;

DO $internal_pin_grants$
BEGIN
  IF has_function_privilege('anon', 'public.enforce_recent_pin_before_delete()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.enforce_recent_pin_before_delete()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Trigger-only PIN function must not be exposed to API roles';
  END IF;

  IF has_function_privilege('anon', 'public.consume_recent_user_pin(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.consume_recent_user_pin(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'PIN-consumption helper must not be exposed to client API roles';
  END IF;

  IF NOT has_function_privilege('service_role', 'public.consume_recent_user_pin(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Trusted Edge Function must retain PIN-consumption access';
  END IF;
END;
$internal_pin_grants$;

COMMIT;
