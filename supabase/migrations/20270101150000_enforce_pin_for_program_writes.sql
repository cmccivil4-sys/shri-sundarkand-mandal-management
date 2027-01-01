-- Program create/update actions already require a PIN in the UI.
-- Enforce the same one-time proof for direct PostgREST writes.
BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_recent_pin_before_program_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  -- Trusted service-role jobs do not have an interactive user PIN session.
  IF COALESCE(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL
     OR NOT public.is_current_user_account_manager(NEW.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Admin or Co-Admin required.';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.mandal_id IS DISTINCT FROM OLD.mandal_id THEN
    RAISE EXCEPTION 'A program cannot be moved between Mandals.';
  END IF;

  PERFORM public.consume_recent_user_pin(NEW.mandal_id, auth.uid());
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_recent_pin_before_program_write()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_programs_require_recent_pin_write ON public.programs;
CREATE TRIGGER trg_programs_require_recent_pin_write
BEFORE INSERT OR UPDATE ON public.programs
FOR EACH ROW EXECUTE FUNCTION public.enforce_recent_pin_before_program_write();

DO $program_pin_contract$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.programs'::regclass
      AND tgname = 'trg_programs_require_recent_pin_write'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Program INSERT/UPDATE PIN trigger was not installed';
  END IF;

  IF pg_get_functiondef(
    'public.enforce_recent_pin_before_program_write()'::regprocedure
  ) NOT ILIKE '%consume_recent_user_pin%' THEN
    RAISE EXCEPTION 'Program write trigger must consume one-time PIN proof';
  END IF;
END;
$program_pin_contract$;

NOTIFY pgrst, 'reload schema';
COMMIT;
