-- 20261222012000_manage_verified_backup_history.sql
-- Purpose: Admin-only hardened RPCs to rename or delete verified cloud backup
-- manifests for the active Mandal, plus Mandal-scoped storage DELETE policy.
-- Preserves all existing backup rows, SHA-256 checksums, and storage objects.

BEGIN;

-- Allow authenticated active Admins to remove backup objects strictly inside
-- their own Mandal's folder in the private mandal-cloud-backups bucket.
DROP POLICY IF EXISTS "Admins delete backup objects in own Mandal folder" ON storage.objects;
CREATE POLICY "Admins delete backup objects in own Mandal folder"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'mandal-cloud-backups'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND public.is_current_admin(((storage.foldername(name))[1])::uuid)
);

-- Keep public.mandal_backup_runs free of direct client UPDATE/DELETE grants;
-- mutations go strictly through the audited RPC functions below.
REVOKE UPDATE, DELETE ON public.mandal_backup_runs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rename_cloud_backup_manifest(
  p_mandal_id uuid,
  p_backup_id uuid,
  p_new_file_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_actor_email text;
  v_old_file_name text;
  v_clean_name text;
  v_base text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_mandal_id IS NULL OR p_backup_id IS NULL THEN
    RAISE EXCEPTION 'Valid Mandal and backup IDs are required.';
  END IF;

  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal administrator required.';
  END IF;

  v_clean_name := btrim(coalesce(p_new_file_name, ''));
  -- Reject path separators, illegal filename characters, control chars, or traversal.
  IF v_clean_name = ''
     OR v_clean_name ~ '[\\/:*?"<>|[:cntrl:]]'
     OR v_clean_name LIKE '%..%' THEN
    RAISE EXCEPTION 'Invalid backup file name.';
  END IF;

  -- Collapse whitespace into single hyphens and ensure lowercase .json suffix.
  v_clean_name := regexp_replace(v_clean_name, '\s+', '-', 'g');
  IF lower(right(v_clean_name, 5)) = '.json' THEN
    v_base := left(v_clean_name, char_length(v_clean_name) - 5);
  ELSE
    v_base := v_clean_name;
  END IF;

  v_base := regexp_replace(v_base, '^[.-]+|[.-]+$', '', 'g');
  IF v_base = '' OR char_length(v_base) > 120 THEN
    RAISE EXCEPTION 'Backup file name must be between 1 and 120 characters.';
  END IF;

  v_clean_name := v_base || '.json';

  SELECT file_name
  INTO v_old_file_name
  FROM public.mandal_backup_runs
  WHERE id = p_backup_id
    AND mandal_id = p_mandal_id
    AND verified = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verified backup record not found for this Mandal.';
  END IF;

  UPDATE public.mandal_backup_runs
  SET file_name = v_clean_name
  WHERE id = p_backup_id
    AND mandal_id = p_mandal_id;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = v_user_id;

  INSERT INTO public.admin_audit_log (
    mandal_id,
    actor_user_id,
    actor_email,
    action,
    details
  ) VALUES (
    p_mandal_id,
    v_user_id,
    v_actor_email,
    'CLOUD_BACKUP_RENAMED',
    jsonb_build_object(
      'backup_id', p_backup_id,
      'old_file_name', v_old_file_name,
      'new_file_name', v_clean_name
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'id', p_backup_id,
    'old_file_name', v_old_file_name,
    'file_name', v_clean_name
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rename_cloud_backup_manifest(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rename_cloud_backup_manifest(uuid, uuid, text)
  TO authenticated;

COMMENT ON FUNCTION public.rename_cloud_backup_manifest(uuid, uuid, text) IS
  'Admin-only rename of a verified backup manifest display/download file name without altering storage_path or SHA-256 checksum.';

CREATE OR REPLACE FUNCTION public.delete_cloud_backup_manifest(
  p_mandal_id uuid,
  p_backup_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_actor_email text;
  v_pin_event_id uuid;
  v_pin_event_type text;
  v_pin_event_created_at timestamptz;
  v_storage_path text;
  v_file_name text;
  v_sha256 text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_mandal_id IS NULL OR p_backup_id IS NULL THEN
    RAISE EXCEPTION 'Valid Mandal and backup IDs are required.';
  END IF;

  PERFORM 1
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id
    AND user_id = v_user_id
    AND role = 'admin'
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Access denied: active Mandal administrator required.';
  END IF;

  -- Require a fresh, successful, one-time Admin PIN verification event.
  SELECT id, event_type, created_at
  INTO v_pin_event_id, v_pin_event_type, v_pin_event_created_at
  FROM public.admin_security_pin_events
  WHERE mandal_id = p_mandal_id
    AND user_id = v_user_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND
     OR v_pin_event_type <> 'pin_verified'
     OR v_pin_event_created_at < now() - interval '2 minutes' THEN
    RAISE EXCEPTION 'A fresh Admin PIN verification is required before deleting a backup.';
  END IF;

  -- Consume the proof so it cannot be replayed.
  DELETE FROM public.admin_security_pin_events
  WHERE id = v_pin_event_id
    AND mandal_id = p_mandal_id
    AND user_id = v_user_id;

  DELETE FROM public.mandal_backup_runs
  WHERE id = p_backup_id
    AND mandal_id = p_mandal_id
    AND verified = true
  RETURNING storage_path, file_name, sha256
  INTO v_storage_path, v_file_name, v_sha256;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verified backup record not found for this Mandal.';
  END IF;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = v_user_id;

  INSERT INTO public.admin_audit_log (
    mandal_id,
    actor_user_id,
    actor_email,
    action,
    details
  ) VALUES (
    p_mandal_id,
    v_user_id,
    v_actor_email,
    'CLOUD_BACKUP_DELETED',
    jsonb_build_object(
      'backup_id', p_backup_id,
      'file_name', v_file_name,
      'storage_path', v_storage_path,
      'sha256', v_sha256,
      'pin_verified', true
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'id', p_backup_id,
    'file_name', v_file_name,
    'storage_path', v_storage_path
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_cloud_backup_manifest(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_cloud_backup_manifest(uuid, uuid)
  TO authenticated;

COMMENT ON FUNCTION public.delete_cloud_backup_manifest(uuid, uuid) IS
  'Admin-only atomic deletion of one verified backup manifest after consuming a fresh PIN verification event; returns storage_path for cleanup.';

COMMIT;
