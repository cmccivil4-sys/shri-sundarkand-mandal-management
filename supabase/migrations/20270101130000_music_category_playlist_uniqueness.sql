-- Ensure one canonical category playlist per Mandal.
-- Existing duplicates are reported, never deleted or silently consolidated.
BEGIN;

DO $block$
DECLARE
  v_duplicate record;
BEGIN
  SELECT mandal_id, lower(btrim(title)) AS normalized_title, count(*) AS row_count
    INTO v_duplicate
  FROM public.mandal_music_playlists
  GROUP BY mandal_id, lower(btrim(title))
  HAVING count(*) > 1
  ORDER BY mandal_id, normalized_title
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION
      'Music playlist uniqueness migration blocked: duplicate title "%" for Mandal % (% rows). Review and consolidate records manually before retrying.',
      v_duplicate.normalized_title, v_duplicate.mandal_id, v_duplicate.row_count;
  END IF;
END;
$block$;

CREATE UNIQUE INDEX IF NOT EXISTS mandal_music_playlists_mandal_title_normalized_uidx
  ON public.mandal_music_playlists (mandal_id, lower(btrim(title)));

COMMIT;
