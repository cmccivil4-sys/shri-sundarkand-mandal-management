-- Require a fresh Admin/Co-Admin PIN proof when a program is closed.
-- Once COMPLETED, a program cannot be reopened or rescheduled.
-- Program deletion already has its own recent-PIN trigger and RLS transaction guard.

CREATE OR REPLACE FUNCTION public.enforce_program_lifecycle_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'COMPLETED'
       AND (
         NEW.status IS DISTINCT FROM OLD.status
         OR NEW.date IS DISTINCT FROM OLD.date
       ) THEN
      RAISE EXCEPTION 'A closed program cannot be reopened or rescheduled.';
    END IF;

    IF OLD.status IS DISTINCT FROM 'COMPLETED'
       AND NEW.status = 'COMPLETED' THEN
      IF NEW.date IS DISTINCT FROM OLD.date THEN
        RAISE EXCEPTION 'The program date cannot be changed while closing the program.';
      END IF;

      IF auth.uid() IS NULL
         OR NOT public.is_current_user_account_manager(OLD.mandal_id) THEN
        RAISE EXCEPTION 'Access denied: active Admin or Co-Admin required to close a program.';
      END IF;

      PERFORM public.consume_recent_user_pin(OLD.mandal_id, auth.uid());
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_programs_lifecycle_guard ON public.programs;

CREATE TRIGGER trg_programs_lifecycle_guard
BEFORE UPDATE ON public.programs
FOR EACH ROW
EXECUTE FUNCTION public.enforce_program_lifecycle_guard();

REVOKE ALL ON FUNCTION public.enforce_program_lifecycle_guard() FROM PUBLIC, anon, authenticated;
