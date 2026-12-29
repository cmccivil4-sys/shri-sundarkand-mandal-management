DO $block$
DECLARE
  v_bucket_public boolean;
  v_bucket_limit bigint;
BEGIN
  SELECT public, file_size_limit INTO v_bucket_public, v_bucket_limit
  FROM storage.buckets WHERE id='bhajan-library';
  IF v_bucket_public IS DISTINCT FROM false OR v_bucket_limit <> 52428800 THEN
    RAISE EXCEPTION 'Bhajan bucket must be private and limited to 50 MiB';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id='bhajan-library'
      AND allowed_mime_types @> ARRAY['application/pdf','application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document']::text[]
  ) THEN
    RAISE EXCEPTION 'Bhajan bucket is missing supported PDF/Word MIME types';
  END IF;
END;
$block$;

SET ROLE authenticated;

DO $block$
DECLARE
  v_mandal_id uuid := '22222222-2222-4222-8222-222222222222';
  v_published_id uuid := '33333333-3333-4333-8333-333333333333';
  v_private_id uuid := '44444444-4444-4444-8444-444444444444';
  v_new_id uuid;
  v_visible_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='bhajan_library_items'
      AND column_name='unicode_text'
  ) THEN
    RAISE EXCEPTION 'Bhajan Unicode text column is missing';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.bhajan_library_items'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on bhajan_library_items';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.bhajan_library_upload_sessions'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on bhajan_library_upload_sessions';
  END IF;

  IF has_table_privilege('anon','public.bhajan_library_items','SELECT') THEN
    RAISE EXCEPTION 'anon unexpectedly has SELECT on Bhajan Library';
  END IF;
  IF NOT has_table_privilege('authenticated','public.bhajan_library_items','SELECT') THEN
    RAISE EXCEPTION 'authenticated is missing SELECT on Bhajan Library';
  END IF;
  IF has_table_privilege('authenticated','public.bhajan_library_upload_sessions','SELECT') THEN
    RAISE EXCEPTION 'authenticated unexpectedly has access to upload sessions';
  END IF;
  IF NOT has_table_privilege('service_role','public.bhajan_library_upload_sessions','SELECT')
     OR NOT has_table_privilege('service_role','public.bhajan_library_upload_sessions','INSERT') THEN
    RAISE EXCEPTION 'service_role is missing upload-session access';
  END IF;

  PERFORM set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
  PERFORM set_config('test.is_manager','false',false);
  PERFORM set_config('test.is_reader','true',false);

  SELECT count(*) INTO v_visible_count FROM public.bhajan_library_items;
  IF v_visible_count <> 1 THEN
    RAISE EXCEPTION 'Reader should see only published Bhajan items; saw %', v_visible_count;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.bhajan_library_items
    WHERE id=v_published_id AND unicode_text='राम राम'
  ) THEN
    RAISE EXCEPTION 'Published Unicode text was not readable';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bhajan_library_items WHERE id=v_private_id) THEN
    RAISE EXCEPTION 'Reader can see an unpublished Bhajan item';
  END IF;

  DELETE FROM public.bhajan_library_items WHERE id=v_published_id;
  IF NOT EXISTS (SELECT 1 FROM public.bhajan_library_items WHERE id=v_published_id) THEN
    RAISE EXCEPTION 'Non-manager unexpectedly deleted a Bhajan item';
  END IF;

  BEGIN
    INSERT INTO public.bhajan_library_items (
      mandal_id,title,language,first_line,category,mime_type,file_size_bytes,
      file_name,storage_path,is_published,uploaded_by
    ) VALUES (
      v_mandal_id,'Reader upload','मराठी','पहिली ओळ','भजन',
      'application/pdf',100,'reader.pdf',
      'reader/session/reader.pdf',true,'11111111-1111-4111-8111-111111111111'
    );
    RAISE EXCEPTION 'EXPECTED_MANAGER_POLICY_REJECTION';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('test.is_manager','true',false);
  SELECT count(*) INTO v_visible_count FROM public.bhajan_library_items;
  IF v_visible_count <> 2 THEN
    RAISE EXCEPTION 'Manager should see published and unpublished Bhajan items; saw %', v_visible_count;
  END IF;

  INSERT INTO public.bhajan_library_items (
    mandal_id,title,language,first_line,category,mime_type,file_size_bytes,
    file_name,storage_path,unicode_text,is_published,uploaded_by
  ) VALUES (
    v_mandal_id,'Manager upload','मराठी','नवीन पहिली ओळ','भजन',
    'application/pdf',100,'manager.pdf',
    'manager/session/manager.pdf','नवीन मजकूर',true,'11111111-1111-4111-8111-111111111111'
  ) RETURNING id INTO v_new_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.bhajan_library_items
    WHERE id=v_new_id AND unicode_text='नवीन मजकूर'
  ) THEN
    RAISE EXCEPTION 'Manager could not create a Bhajan item with Unicode text';
  END IF;
END;
$block$;

RESET ROLE;
