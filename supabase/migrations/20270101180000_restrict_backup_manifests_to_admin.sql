-- Backup UI and storage access are Admin-only. Co-Admins must not read or
-- forge backup manifest rows when they cannot access the corresponding files.
BEGIN;

DROP POLICY IF EXISTS "Admins create own Mandal backup manifests"
  ON public.mandal_backup_runs;
CREATE POLICY "Admins create own Mandal backup manifests"
  ON public.mandal_backup_runs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_current_admin(mandal_id)
    AND created_by = (SELECT auth.uid())
    AND verified = true
    AND verified_at IS NOT NULL
  );

DROP POLICY IF EXISTS "Admins read own Mandal backup manifests"
  ON public.mandal_backup_runs;
CREATE POLICY "Admins read own Mandal backup manifests"
  ON public.mandal_backup_runs
  FOR SELECT
  TO authenticated
  USING (public.is_current_admin(mandal_id));

DO $backup_manifest_admin_only$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='mandal_backup_runs'
      AND policyname='Admins read own Mandal backup manifests'
      AND cmd='SELECT'
      AND qual ILIKE '%is_current_admin%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='mandal_backup_runs'
      AND policyname='Admins create own Mandal backup manifests'
      AND cmd='INSERT'
      AND with_check ILIKE '%is_current_admin%'
  ) THEN
    RAISE EXCEPTION 'Backup manifest SELECT/INSERT must be Admin-only';
  END IF;
END;
$backup_manifest_admin_only$;

NOTIFY pgrst, 'reload schema';
COMMIT;
