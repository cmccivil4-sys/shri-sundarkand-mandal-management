SET ROLE authenticated;

DO $block$
DECLARE
  v_mandal_id uuid := '22222222-2222-4222-8222-222222222222';
  v_published_id uuid := '33333333-3333-4333-8333-333333333333';
  v_private_id uuid := '44444444-4444-4444-8444-444444444444';
  v_new_playlist_id uuid;
  v_visible_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='mandal_music_playlist_items'
      AND column_name='artist'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='mandal_music_playlist_items'
      AND column_name='duration_label'
  ) THEN
    RAISE EXCEPTION 'Music artist/duration metadata columns are missing';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.mandal_music_playlists'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on mandal_music_playlists';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.mandal_music_playlist_items'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on mandal_music_playlist_items';
  END IF;

  IF has_table_privilege('anon','public.mandal_music_playlists','SELECT')
     OR has_table_privilege('anon','public.mandal_music_playlist_items','SELECT') THEN
    RAISE EXCEPTION 'anon unexpectedly has SELECT on Music tables';
  END IF;
  IF NOT has_table_privilege('authenticated','public.mandal_music_playlists','SELECT')
     OR NOT has_table_privilege('authenticated','public.mandal_music_playlist_items','SELECT') THEN
    RAISE EXCEPTION 'authenticated is missing SELECT on Music tables';
  END IF;

  PERFORM set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
  PERFORM set_config('test.is_manager','false',false);
  PERFORM set_config('test.is_reader','true',false);

  SELECT count(*) INTO v_visible_count FROM public.mandal_music_playlists;
  IF v_visible_count <> 1 THEN
    RAISE EXCEPTION 'Reader should see only the published playlist; saw %', v_visible_count;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.mandal_music_playlist_items
    WHERE playlist_id = v_private_id
  ) THEN
    RAISE EXCEPTION 'Reader can see items from an unpublished playlist';
  END IF;

  DELETE FROM public.mandal_music_playlist_items WHERE playlist_id = v_published_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_music_playlist_items
    WHERE playlist_id = v_published_id
  ) THEN
    RAISE EXCEPTION 'Non-manager unexpectedly deleted a Music track';
  END IF;

  BEGIN
    INSERT INTO public.mandal_music_playlists (mandal_id,title,is_published)
    VALUES (v_mandal_id,'Reader must not create',true);
    RAISE EXCEPTION 'EXPECTED_MANAGER_POLICY_REJECTION';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('test.is_manager','true',false);
  SELECT count(*) INTO v_visible_count FROM public.mandal_music_playlists;
  IF v_visible_count <> 2 THEN
    RAISE EXCEPTION 'Manager should see both published and unpublished playlists; saw %', v_visible_count;
  END IF;

  INSERT INTO public.mandal_music_playlists (mandal_id,title,is_published)
  VALUES (v_mandal_id,'Manager-created',true)
  RETURNING id INTO v_new_playlist_id;

  INSERT INTO public.mandal_music_playlist_items (
    playlist_id,youtube_video_id,title,artist,duration_label
  ) VALUES (
    v_new_playlist_id,'abcdefghijk','Test Track','Test Artist','03:45'
  );

  IF NOT EXISTS (
    SELECT 1 FROM public.mandal_music_playlist_items
    WHERE playlist_id = v_new_playlist_id
      AND artist = 'Test Artist'
      AND duration_label = '03:45'
  ) THEN
    RAISE EXCEPTION 'Manager could not create a Music track with metadata';
  END IF;
END;
$block$;

RESET ROLE;
