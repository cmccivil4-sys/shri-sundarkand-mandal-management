CREATE TABLE public.mandal_backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL,
  created_by uuid NOT NULL,
  verified boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  file_path text NOT NULL,
  file_size bigint NOT NULL,
  sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mandal_backup_runs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.mandal_backup_runs TO authenticated;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_current_admin(p_mandal_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
AS $function$
  SELECT COALESCE(current_setting('test.is_admin', true), 'false') = 'true'
$function$;

INSERT INTO public.mandal_backup_runs(
  mandal_id,created_by,verified,verified_at,file_path,file_size,sha256
) VALUES (
  '22222222-2222-4222-8222-222222222222',
  '11111111-1111-4111-8111-111111111111',
  true,now(),'mandal/backups/existing.json',128,repeat('a',64)
);

\ir ../supabase/migrations/20270101180000_restrict_backup_manifests_to_admin.sql

SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
SELECT set_config('test.is_admin','true',false);
SET ROLE authenticated;

DO $admin_can_read_manifest$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.mandal_backup_runs;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin should read the Mandal backup manifest'; END IF;
END;
$admin_can_read_manifest$;

INSERT INTO public.mandal_backup_runs(
  mandal_id,created_by,verified,verified_at,file_path,file_size,sha256
) VALUES (
  '22222222-2222-4222-8222-222222222222',
  auth.uid(),true,now(),'mandal/backups/admin-created.json',256,repeat('b',64)
);

SELECT set_config('test.is_admin','false',false);
SELECT set_config('test.is_manager','true',false);

DO $coadmin_cannot_read_manifest$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.mandal_backup_runs;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Co-Admin must not read Admin-only backup manifests'; END IF;
END;
$coadmin_cannot_read_manifest$;

DO $coadmin_cannot_insert_manifest$
DECLARE v_state text;
BEGIN
  BEGIN
    INSERT INTO public.mandal_backup_runs(
      mandal_id,created_by,verified,verified_at,file_path,file_size,sha256
    ) VALUES (
      '22222222-2222-4222-8222-222222222222',
      auth.uid(),true,now(),'mandal/backups/forged.json',512,repeat('c',64)
    );
    RAISE EXCEPTION 'Expected Co-Admin manifest insert to be denied';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
    IF v_state <> '42501' THEN RAISE; END IF;
  END;
END;
$coadmin_cannot_insert_manifest$;

SELECT set_config('test.is_manager','false',false);

DO $member_cannot_read_manifest$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.mandal_backup_runs;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Member/User must not read Admin-only backup manifests'; END IF;
END;
$member_cannot_read_manifest$;

RESET ROLE;
SELECT 'Admin-only backup manifest RLS tests passed' AS result;
