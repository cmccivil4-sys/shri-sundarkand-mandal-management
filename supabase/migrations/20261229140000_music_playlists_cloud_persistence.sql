-- Persist the Mandal's YouTube playlists in Supabase.
-- Admin/Co-Admin manage tracks; approved Members and Users can read published playlists.
BEGIN;

CREATE TABLE IF NOT EXISTS public.mandal_music_playlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  description text,
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mandal_music_playlists_visible_idx
  ON public.mandal_music_playlists (mandal_id, is_published, sort_order);

ALTER TABLE public.mandal_music_playlists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandal_music_playlists FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mandal_music_playlists TO authenticated;

DROP POLICY IF EXISTS mandal_music_playlists_read ON public.mandal_music_playlists;
CREATE POLICY mandal_music_playlists_read
  ON public.mandal_music_playlists FOR SELECT TO authenticated
  USING (
    public.is_current_user_account_manager(mandal_id)
    OR (is_published = true AND public.is_current_user_program_reader(mandal_id))
  );

DROP POLICY IF EXISTS mandal_music_playlists_manage_insert ON public.mandal_music_playlists;
CREATE POLICY mandal_music_playlists_manage_insert
  ON public.mandal_music_playlists FOR INSERT TO authenticated
  WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS mandal_music_playlists_manage_update ON public.mandal_music_playlists;
CREATE POLICY mandal_music_playlists_manage_update
  ON public.mandal_music_playlists FOR UPDATE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id))
  WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS mandal_music_playlists_manage_delete ON public.mandal_music_playlists;
CREATE POLICY mandal_music_playlists_manage_delete
  ON public.mandal_music_playlists FOR DELETE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id));

CREATE TABLE IF NOT EXISTS public.mandal_music_playlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  playlist_id uuid NOT NULL REFERENCES public.mandal_music_playlists(id) ON DELETE CASCADE,
  youtube_video_id text NOT NULL CHECK (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  artist text,
  duration_label text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (playlist_id, youtube_video_id),
  CHECK (artist IS NULL OR length(btrim(artist)) <= 160),
  CHECK (duration_label IS NULL OR length(btrim(duration_label)) <= 40)
);

ALTER TABLE public.mandal_music_playlist_items
  ADD COLUMN IF NOT EXISTS artist text,
  ADD COLUMN IF NOT EXISTS duration_label text;

DO $block$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.mandal_music_playlist_items'::regclass
      AND conname = 'mandal_music_playlist_items_artist_check'
  ) THEN
    ALTER TABLE public.mandal_music_playlist_items
      ADD CONSTRAINT mandal_music_playlist_items_artist_check
      CHECK (artist IS NULL OR length(btrim(artist)) <= 160);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.mandal_music_playlist_items'::regclass
      AND conname = 'mandal_music_playlist_items_duration_label_check'
  ) THEN
    ALTER TABLE public.mandal_music_playlist_items
      ADD CONSTRAINT mandal_music_playlist_items_duration_label_check
      CHECK (duration_label IS NULL OR length(btrim(duration_label)) <= 40);
  END IF;
END;
$block$;

CREATE INDEX IF NOT EXISTS mandal_music_playlist_items_order_idx
  ON public.mandal_music_playlist_items (playlist_id, is_active, sort_order);

ALTER TABLE public.mandal_music_playlist_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandal_music_playlist_items FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mandal_music_playlist_items TO authenticated;

DROP POLICY IF EXISTS mandal_music_playlist_items_read ON public.mandal_music_playlist_items;
CREATE POLICY mandal_music_playlist_items_read
  ON public.mandal_music_playlist_items FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.mandal_music_playlists p
      WHERE p.id = playlist_id
        AND (
          public.is_current_user_account_manager(p.mandal_id)
          OR (p.is_published = true AND public.is_current_user_program_reader(p.mandal_id))
        )
    )
  );

DROP POLICY IF EXISTS mandal_music_playlist_items_manage_insert ON public.mandal_music_playlist_items;
CREATE POLICY mandal_music_playlist_items_manage_insert
  ON public.mandal_music_playlist_items FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.mandal_music_playlists p
      WHERE p.id = playlist_id
        AND public.is_current_user_account_manager(p.mandal_id)
    )
  );

DROP POLICY IF EXISTS mandal_music_playlist_items_manage_update ON public.mandal_music_playlist_items;
CREATE POLICY mandal_music_playlist_items_manage_update
  ON public.mandal_music_playlist_items FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.mandal_music_playlists p
      WHERE p.id = playlist_id
        AND public.is_current_user_account_manager(p.mandal_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.mandal_music_playlists p
      WHERE p.id = playlist_id
        AND public.is_current_user_account_manager(p.mandal_id)
    )
  );

DROP POLICY IF EXISTS mandal_music_playlist_items_manage_delete ON public.mandal_music_playlist_items;
CREATE POLICY mandal_music_playlist_items_manage_delete
  ON public.mandal_music_playlist_items FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.mandal_music_playlists p
      WHERE p.id = playlist_id
        AND public.is_current_user_account_manager(p.mandal_id)
    )
  );

COMMIT;
