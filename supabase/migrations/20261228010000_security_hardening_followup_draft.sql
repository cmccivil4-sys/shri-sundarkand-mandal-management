-- ============================================================================
-- DRAFT MIGRATION — DO NOT EXECUTE AUTOMATICALLY
-- Security Hardening Follow-up (from Read-Only Audit)
--
-- Fixes:
--   1. Revoke direct EXECUTE on trigger function public.validate_path_booking_rules().
--   2. Require requested_by = auth.uid() on path_bookings_insert RLS policy.
--   3. Block rescheduling onto past/today dates and block state changes out of
--      terminal CANCELLED / REJECTED statuses in decide_path_booking().
--
-- MANDATORY PRE-EXECUTION GATES:
--   * Verified staging backup + explicit owner approval.
-- ============================================================================

BEGIN;

-- 1. Trigger-only function must not be directly executable via API roles
REVOKE ALL ON FUNCTION public.validate_path_booking_rules() FROM PUBLIC, anon, authenticated;

-- 2. Require authenticated owner attribution on new path booking inserts
DROP POLICY IF EXISTS path_bookings_insert ON public.path_bookings;
CREATE POLICY path_bookings_insert ON public.path_bookings
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'PENDING'
    AND requested_by = (SELECT auth.uid())
    AND preferred_date > CURRENT_DATE
    AND (
      public.is_current_member(mandal_id)
      OR EXISTS (
        SELECT 1
        FROM public.registration_approval_requests rar
        WHERE rar.user_id = (SELECT auth.uid())
          AND rar.mandal_id = path_bookings.mandal_id
          AND rar.status = 'APPROVED'
      )
    )
  );

-- 3. Guard terminal statuses and past-date reschedules in decide_path_booking
CREATE OR REPLACE FUNCTION public.decide_path_booking(
  p_booking_id uuid,
  p_status text,
  p_preferred_date date DEFAULT NULL,
  p_start_time time DEFAULT NULL,
  p_end_time time DEFAULT NULL,
  p_admin_note text DEFAULT NULL
)
RETURNS public.path_bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_old public.path_bookings;
  v_new public.path_bookings;
  v_caller_email text;
  v_target_date date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_status NOT IN ('APPROVED', 'REJECTED', 'CANCELLED', 'RESCHEDULED') THEN
    RAISE EXCEPTION 'Invalid booking decision status.';
  END IF;

  SELECT * INTO v_old
  FROM public.path_bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Path booking request not found.';
  END IF;

  IF NOT public.is_current_user_account_manager(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only active Admin or Co-Admin accounts can manage bookings.';
  END IF;

  IF v_old.status IN ('CANCELLED', 'REJECTED') THEN
    RAISE EXCEPTION 'A cancelled or rejected booking cannot be modified.';
  END IF;

  v_target_date := COALESCE(p_preferred_date, v_old.preferred_date);
  IF p_status = 'RESCHEDULED' AND v_target_date <= CURRENT_DATE THEN
    RAISE EXCEPTION 'Cannot reschedule a booking to today or a past date.';
  END IF;

  UPDATE public.path_bookings
  SET status = p_status,
      preferred_date = v_target_date,
      start_time = COALESCE(p_start_time, start_time),
      end_time = COALESCE(p_end_time, end_time),
      admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
      decided_by = auth.uid(),
      decided_at = now(),
      updated_at = now()
  WHERE id = v_old.id
  RETURNING * INTO v_new;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    v_old.mandal_id,
    auth.uid(),
    v_caller_email,
    'PATH_BOOKING_DECIDED',
    jsonb_build_object(
      'booking_id', v_new.id,
      'booking_type', v_new.booking_type,
      'preferred_date', v_new.preferred_date,
      'previous_status', v_old.status,
      'new_status', v_new.status
    )
  );

  RETURN v_new;
END;
$function$;

REVOKE ALL ON FUNCTION public.decide_path_booking(uuid, text, date, time, time, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_path_booking(uuid, text, date, time, time, text) TO authenticated;

COMMIT;
