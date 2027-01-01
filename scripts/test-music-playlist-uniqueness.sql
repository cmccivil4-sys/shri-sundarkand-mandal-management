-- Contract tests for one normalized playlist title per Mandal.
SET ROLE authenticated;

DO $block$
DECLARE
  v_mandal_id uuid := '22222222-2222-4222-8222-222222222222';
  v_other_mandal_id uuid := '55555555-5555-4555-8555-555555555555';
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public'
      AND indexname='mandal_music_playlists_mandal_title_normalized_uidx'
      AND indexdef ILIKE '%UNIQUE INDEX%'
  ) THEN
    RAISE EXCEPTION 'Missing normalized Mandal/title unique index';
  END IF;

  BEGIN
    INSERT INTO public.mandal_music_playlists (mandal_id,title,is_published)
    VALUES (v_mandal_id,' bhajan ',true);
    RAISE EXCEPTION 'EXPECTED_NORMALIZED_DUPLICATE_REJECTION';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  INSERT INTO public.mandals (id) VALUES (v_other_mandal_id);
  INSERT INTO public.mandal_music_playlists (mandal_id,title,is_published)
  VALUES (v_other_mandal_id,'Bhajan',true);

  IF (
    SELECT count(*) FROM public.mandal_music_playlists
    WHERE lower(btrim(title))='bhajan'
  ) <> 2 THEN
    RAISE EXCEPTION 'Same category must remain allowed across different Mandals';
  END IF;
END;
$block$;

RESET ROLE;
