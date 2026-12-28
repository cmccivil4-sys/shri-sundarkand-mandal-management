BEGIN;

-- Align RLS and availability RPC checks with 20261228150000_fix_user_designation_approval_state.sql.
-- Accounts changed to the User designation have no mandal_members row and have
-- registration_approval_requests.status = 'WITHDRAWN' with rejection_reason =
-- 'Account designation changed to user'. Keep deactivated members fail-closed.

DROP POLICY IF EXISTS path_bookings_insert ON public.path_bookings;
CREATE POLICY path_bookings_insert ON public.path_bookings
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'PENDING'
    AND (requested_by IS NULL OR requested_by = (SELECT auth.uid()))
    AND preferred_date > CURRENT_DATE
    AND (
      public.is_current_member(mandal_id)
      OR (
        NOT EXISTS (
          SELECT 1
          FROM public.mandal_members mm
          WHERE mm.user_id = (SELECT auth.uid())
            AND mm.mandal_id = path_bookings.mandal_id
            AND mm.is_active = false
        )
        AND EXISTS (
          SELECT 1
          FROM public.registration_approval_requests rar
          WHERE rar.user_id = (SELECT auth.uid())
            AND rar.mandal_id = path_bookings.mandal_id
            AND (
              rar.status = 'APPROVED'
              OR (
                rar.status = 'WITHDRAWN'
                AND rar.rejection_reason = 'Account designation changed to user'
              )
            )
        )
      )
    )
  );

CREATE OR REPLACE FUNCTION public.get_path_booking_availability(
  p_mandal_id uuid,
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  booking_date date,
  booking_type text,
  start_time time,
  end_time time,
  status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT (
    public.is_current_member(p_mandal_id)
    OR public.is_current_user_account_manager(p_mandal_id)
    OR (
      NOT EXISTS (
        SELECT 1
        FROM public.mandal_members mm
        WHERE mm.user_id = auth.uid()
          AND mm.mandal_id = p_mandal_id
          AND mm.is_active = false
      )
      AND EXISTS (
        SELECT 1
        FROM public.registration_approval_requests rar
        WHERE rar.user_id = auth.uid()
          AND rar.mandal_id = p_mandal_id
          AND (
            rar.status = 'APPROVED'
            OR (
              rar.status = 'WITHDRAWN'
              AND rar.rejection_reason = 'Account designation changed to user'
            )
          )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Access denied for this Mandal availability.';
  END IF;

  RETURN QUERY
  SELECT
    pb.preferred_date,
    pb.booking_type,
    pb.start_time,
    pb.end_time,
    pb.status
  FROM public.path_bookings pb
  WHERE pb.mandal_id = p_mandal_id
    AND pb.preferred_date BETWEEN p_start_date AND p_end_date
    AND pb.status = 'APPROVED'
  ORDER BY pb.preferred_date ASC, pb.start_time ASC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_path_booking_availability(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_path_booking_availability(uuid, date, date) TO authenticated;

DO $$
BEGIN
  IF to_regclass('public.mandal_notifications') IS NOT NULL THEN
    DROP POLICY IF EXISTS "mandal_notifications_select_approved" ON public.mandal_notifications;
    CREATE POLICY "mandal_notifications_select_approved"
      ON public.mandal_notifications
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.mandal_members mm
          WHERE mm.mandal_id = mandal_notifications.mandal_id
            AND mm.user_id = (SELECT auth.uid())
            AND mm.is_active = true
        )
        OR (
          NOT EXISTS (
            SELECT 1
            FROM public.mandal_members mm
            WHERE mm.mandal_id = mandal_notifications.mandal_id
              AND mm.user_id = (SELECT auth.uid())
              AND mm.is_active = false
          )
          AND EXISTS (
            SELECT 1
            FROM public.registration_approval_requests rar
            WHERE rar.mandal_id = mandal_notifications.mandal_id
              AND rar.user_id = (SELECT auth.uid())
              AND (
                rar.status = 'APPROVED'
                OR (
                  rar.status = 'WITHDRAWN'
                  AND rar.rejection_reason = 'Account designation changed to user'
                )
              )
          )
        )
      );
  END IF;
END $$;

COMMIT;
