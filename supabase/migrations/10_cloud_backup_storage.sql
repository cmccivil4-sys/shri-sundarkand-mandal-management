-- 10_cloud_backup_storage.sql
-- Private, Mandal-scoped verified backup objects and immutable backup manifests.
BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('mandal-cloud-backups', 'mandal-cloud-backups', false, 52428800, ARRAY['application/json'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 52428800, allowed_mime_types = ARRAY['application/json'];

CREATE TABLE IF NOT EXISTS public.mandal_backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE RESTRICT,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  record_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  verified boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT verified_timestamp_consistency CHECK ((verified = false AND verified_at IS NULL) OR (verified = true AND verified_at IS NOT NULL))
);

ALTER TABLE public.mandal_backup_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandal_backup_runs FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.mandal_backup_runs TO authenticated;

CREATE POLICY "Admins read own Mandal backup manifests"
ON public.mandal_backup_runs FOR SELECT TO authenticated
USING (public.is_current_admin(mandal_id));

CREATE POLICY "Admins create own Mandal backup manifests"
ON public.mandal_backup_runs FOR INSERT TO authenticated
WITH CHECK (
  public.is_current_admin(mandal_id)
  AND created_by = (SELECT auth.uid())
  AND verified = true
  AND verified_at IS NOT NULL
);

CREATE POLICY "Admins upload backup objects to own Mandal folder"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'mandal-cloud-backups'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND public.is_current_admin(((storage.foldername(name))[1])::uuid)
);

CREATE POLICY "Admins read backup objects in own Mandal folder"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'mandal-cloud-backups'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND public.is_current_admin(((storage.foldername(name))[1])::uuid)
);

COMMIT;
