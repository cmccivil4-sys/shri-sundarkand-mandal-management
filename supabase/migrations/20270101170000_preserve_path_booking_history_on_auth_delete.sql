-- Preserve Path Booking and slot history when an Auth account is deleted.
-- The requester/actor identity is anonymized, not the booking record itself.
BEGIN;

ALTER TABLE public.path_bookings
  ALTER COLUMN booked_by DROP NOT NULL;

ALTER TABLE public.path_bookings
  DROP CONSTRAINT path_bookings_booked_by_fkey;
ALTER TABLE public.path_bookings
  ADD CONSTRAINT path_bookings_booked_by_fkey
  FOREIGN KEY (booked_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.path_bookings
  DROP CONSTRAINT path_bookings_reviewed_by_fkey;
ALTER TABLE public.path_bookings
  ADD CONSTRAINT path_bookings_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.path_booking_slots
  DROP CONSTRAINT path_booking_slots_created_by_fkey;
ALTER TABLE public.path_booking_slots
  ADD CONSTRAINT path_booking_slots_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.path_booking_settings
  DROP CONSTRAINT path_booking_settings_updated_by_fkey;
ALTER TABLE public.path_booking_settings
  ADD CONSTRAINT path_booking_settings_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;

DO $path_booking_auth_retention_contract$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'path_bookings'
      AND column_name = 'booked_by'
      AND is_nullable = 'YES'
  ) THEN
    RAISE EXCEPTION 'path_bookings.booked_by must be nullable for anonymized history retention';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.path_bookings'::regclass
      AND conname = 'path_bookings_booked_by_fkey'
      AND confdeltype = 'n'
      AND convalidated
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.path_bookings'::regclass
      AND conname = 'path_bookings_reviewed_by_fkey'
      AND confdeltype = 'n'
      AND convalidated
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.path_booking_slots'::regclass
      AND conname = 'path_booking_slots_created_by_fkey'
      AND confdeltype = 'n'
      AND convalidated
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.path_booking_settings'::regclass
      AND conname = 'path_booking_settings_updated_by_fkey'
      AND confdeltype = 'n'
      AND convalidated
  ) THEN
    RAISE EXCEPTION 'Path Booking Auth references must use validated ON DELETE SET NULL constraints';
  END IF;
END;
$path_booking_auth_retention_contract$;

COMMIT;
