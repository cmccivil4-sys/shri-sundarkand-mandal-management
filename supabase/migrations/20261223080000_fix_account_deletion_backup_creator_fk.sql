-- Preserve verified backup manifests while allowing a user account to be removed.
-- The creator reference becomes NULL; backup metadata and storage object remain intact.
BEGIN;

ALTER TABLE public.mandal_backup_runs
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.mandal_backup_runs
  DROP CONSTRAINT IF EXISTS mandal_backup_runs_created_by_fkey;

ALTER TABLE public.mandal_backup_runs
  ADD CONSTRAINT mandal_backup_runs_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMIT;
