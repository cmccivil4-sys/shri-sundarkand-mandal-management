DELETE FROM auth.users WHERE id='11111111-1111-4111-8111-111111111111';

DO $assert_path_booking_history_retained$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE user_id='11111111-1111-4111-8111-111111111111'
  ) THEN
    RAISE EXCEPTION 'Mandal membership must cascade with Auth-user deletion';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.path_bookings
    WHERE id='cccccccc-cccc-4ccc-8ccc-cccccccccccc'
      AND booked_by IS NULL AND reviewed_by IS NULL
  ) THEN
    RAISE EXCEPTION 'Path Booking row must survive with requester/reviewer anonymized';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.path_booking_slots
    WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' AND created_by IS NULL
  ) THEN
    RAISE EXCEPTION 'Path Booking slot must survive with creator anonymized';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.path_booking_settings
    WHERE id='99999999-9999-4999-8999-999999999999' AND updated_by IS NULL
  ) THEN
    RAISE EXCEPTION 'Path Booking settings must survive with updater anonymized';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.path_booking_history
    WHERE id='77777777-7777-4777-8777-777777777777'
      AND actor_user_id='11111111-1111-4111-8111-111111111111'
      AND snapshot->>'event'='booking-created'
  ) THEN
    RAISE EXCEPTION 'Immutable Path Booking history snapshot must remain intact';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.path_bookings
    WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd'
      AND booked_by='22222222-2222-4222-8222-222222222222'
  ) THEN
    RAISE EXCEPTION 'Deleting one user must not affect another user bookings';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_members
    WHERE user_id='22222222-2222-4222-8222-222222222222'
  ) THEN
    RAISE EXCEPTION 'Deleting one user must not affect another user membership';
  END IF;
END;
$assert_path_booking_history_retained$;

SELECT 'Auth deletion preserves Path Booking history and cascades Mandal access' AS result;
