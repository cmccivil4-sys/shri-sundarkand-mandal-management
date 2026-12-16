-- Fix expired Admin PIN lockout windows consistently for set, verify and factory-reset RPCs.
-- This is a non-destructive schema/function change: it does not modify existing PINs or transactions.
-- When a failed attempt occurs after a previous 15-minute lockout has expired,
-- start a fresh failure window at 1 and clear the expired lock timestamp.

BEGIN;

CREATE OR REPLACE FUNCTION public.reset_expired_admin_pin_failure_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF OLD.locked_until IS NOT NULL
     AND OLD.locked_until <= now()
     AND NEW.failed_attempts > OLD.failed_attempts THEN
    NEW.failed_attempts := 1;
    NEW.locked_until := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.reset_expired_admin_pin_failure_window() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_reset_expired_admin_pin_failure_window
  ON public.admin_security_pins;

CREATE TRIGGER trg_reset_expired_admin_pin_failure_window
BEFORE UPDATE OF failed_attempts ON public.admin_security_pins
FOR EACH ROW
EXECUTE FUNCTION public.reset_expired_admin_pin_failure_window();

COMMENT ON FUNCTION public.reset_expired_admin_pin_failure_window() IS
  'Starts a fresh Admin PIN failure window after an expired lockout; does not alter successful PIN resets or PIN hashes.';

COMMIT;
