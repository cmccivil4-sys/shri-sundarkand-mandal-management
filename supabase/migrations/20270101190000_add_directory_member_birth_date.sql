-- Store member birth dates in the manager-only directory table.
-- No SMS or automatic birthday notification behavior is introduced.
BEGIN;

ALTER TABLE public.mandal_directory_members
  ADD COLUMN IF NOT EXISTS date_of_birth date;

COMMENT ON COLUMN public.mandal_directory_members.date_of_birth IS
  'Optional date of birth. Access is restricted by the directory table RLS policies to active Admins and Co-Admins.';

DO $birthday_privacy_contract$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public'
      AND table_name='mandal_directory_members'
      AND column_name='date_of_birth'
      AND data_type='date'
      AND is_nullable='YES'
  ) THEN
    RAISE EXCEPTION 'mandal_directory_members.date_of_birth must exist as an optional date';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='mandal_directory_members'
      AND cmd='SELECT'
      AND qual ILIKE '%is_current_user_account_manager%'
  ) THEN
    RAISE EXCEPTION 'Birthday data must remain protected by manager-only directory SELECT policy';
  END IF;
END;
$birthday_privacy_contract$;

NOTIFY pgrst, 'reload schema';
COMMIT;
