-- Version 2.0 Part 1B: Bhajan Library, Reader, Music, Drive connection metadata, and Birthday controls.
-- No external content is seeded. Scripture text must be supplied and approved by the Mandal.

CREATE TABLE IF NOT EXISTS public.mandal_google_drive_connections (
  mandal_id uuid PRIMARY KEY REFERENCES public.mandals(id) ON DELETE CASCADE,
  google_account_email text,
  drive_folder_id text,
  encrypted_refresh_token text NOT NULL,
  token_key_version integer NOT NULL DEFAULT 1 CHECK (token_key_version > 0),
  connection_status text NOT NULL DEFAULT 'CONNECTED'
    CHECK (connection_status IN ('CONNECTED', 'REAUTH_REQUIRED', 'DISCONNECTED')),
  connected_by uuid REFERENCES auth.users(id),
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mandal_google_drive_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandal_google_drive_connections FROM anon, authenticated;
GRANT ALL ON public.mandal_google_drive_connections TO service_role;

CREATE TABLE IF NOT EXISTS public.bhajan_library_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  language text NOT NULL DEFAULT 'मराठी' CHECK (length(btrim(language)) BETWEEN 1 AND 40),
  first_line text,
  category text,
  mime_type text NOT NULL CHECK (mime_type IN (
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'application/rtf'
  )),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 52428800),
  drive_file_id text NOT NULL,
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mandal_id, drive_file_id)
);
CREATE INDEX IF NOT EXISTS bhajan_library_published_idx
ON public.bhajan_library_items (mandal_id, is_published, sort_order, title);
ALTER TABLE public.bhajan_library_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bhajan_library_items FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bhajan_library_items TO authenticated;

DROP POLICY IF EXISTS bhajan_library_read ON public.bhajan_library_items;
CREATE POLICY bhajan_library_read
ON public.bhajan_library_items FOR SELECT TO authenticated
USING (
  public.is_current_user_account_manager(mandal_id)
  OR (is_published = true AND public.is_current_user_program_reader(mandal_id))
);
DROP POLICY IF EXISTS bhajan_library_manage ON public.bhajan_library_items;
CREATE POLICY bhajan_library_manage
ON public.bhajan_library_items FOR ALL TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));

CREATE TABLE IF NOT EXISTS public.sundarkand_reader_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  section_key text NOT NULL CHECK (length(btrim(section_key)) BETWEEN 1 AND 100),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  language text NOT NULL DEFAULT 'मराठी' CHECK (length(btrim(language)) BETWEEN 1 AND 40),
  content text NOT NULL,
  source_name text,
  source_reference text,
  is_approved boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mandal_id, section_key, language),
  UNIQUE (mandal_id, id)
);
CREATE INDEX IF NOT EXISTS sundarkand_reader_sections_order_idx
ON public.sundarkand_reader_sections (mandal_id, language, is_approved, sort_order);
ALTER TABLE public.sundarkand_reader_sections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sundarkand_reader_sections FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sundarkand_reader_sections TO authenticated;

DROP POLICY IF EXISTS sundarkand_reader_sections_read ON public.sundarkand_reader_sections;
CREATE POLICY sundarkand_reader_sections_read
ON public.sundarkand_reader_sections FOR SELECT TO authenticated
USING (
  public.is_current_user_account_manager(mandal_id)
  OR (is_approved = true AND public.is_current_user_program_reader(mandal_id))
);
DROP POLICY IF EXISTS sundarkand_reader_sections_manage ON public.sundarkand_reader_sections;
CREATE POLICY sundarkand_reader_sections_manage
ON public.sundarkand_reader_sections FOR ALL TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));

CREATE TABLE IF NOT EXISTS public.sundarkand_reader_bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  section_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (section_id, user_id),
  CONSTRAINT sundarkand_bookmarks_mandal_section_fk
    FOREIGN KEY (mandal_id, section_id)
    REFERENCES public.sundarkand_reader_sections (mandal_id, id)
    ON DELETE CASCADE
);
ALTER TABLE public.sundarkand_reader_bookmarks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sundarkand_reader_bookmarks FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sundarkand_reader_bookmarks TO authenticated;

DROP POLICY IF EXISTS sundarkand_bookmarks_own_read ON public.sundarkand_reader_bookmarks;
CREATE POLICY sundarkand_bookmarks_own_read
ON public.sundarkand_reader_bookmarks FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id));
DROP POLICY IF EXISTS sundarkand_bookmarks_own_insert ON public.sundarkand_reader_bookmarks;
CREATE POLICY sundarkand_bookmarks_own_insert
ON public.sundarkand_reader_bookmarks FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id));
DROP POLICY IF EXISTS sundarkand_bookmarks_own_update ON public.sundarkand_reader_bookmarks;
CREATE POLICY sundarkand_bookmarks_own_update
ON public.sundarkand_reader_bookmarks FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id))
WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id));
DROP POLICY IF EXISTS sundarkand_bookmarks_own_delete ON public.sundarkand_reader_bookmarks;
CREATE POLICY sundarkand_bookmarks_own_delete
ON public.sundarkand_reader_bookmarks FOR DELETE TO authenticated
USING (user_id = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id));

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
DROP POLICY IF EXISTS mandal_music_playlists_manage ON public.mandal_music_playlists;
CREATE POLICY mandal_music_playlists_manage
ON public.mandal_music_playlists FOR ALL TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));

CREATE TABLE IF NOT EXISTS public.mandal_music_playlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  playlist_id uuid NOT NULL REFERENCES public.mandal_music_playlists(id) ON DELETE CASCADE,
  youtube_video_id text NOT NULL CHECK (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (playlist_id, youtube_video_id)
);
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
    SELECT 1 FROM public.mandal_music_playlists p
    WHERE p.id = playlist_id
      AND (
        public.is_current_user_account_manager(p.mandal_id)
        OR (p.is_published = true AND public.is_current_user_program_reader(p.mandal_id))
      )
  )
);
DROP POLICY IF EXISTS mandal_music_playlist_items_manage ON public.mandal_music_playlist_items;
CREATE POLICY mandal_music_playlist_items_manage
ON public.mandal_music_playlist_items FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.mandal_music_playlists p
    WHERE p.id = playlist_id AND public.is_current_user_account_manager(p.mandal_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.mandal_music_playlists p
    WHERE p.id = playlist_id AND public.is_current_user_account_manager(p.mandal_id)
  )
);

ALTER TABLE public.mandal_directory_members
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS birthday_sms_opt_in boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS birthday_sms_opt_in_at timestamptz,
  ADD COLUMN IF NOT EXISTS birthday_sms_consent_method text;
CREATE UNIQUE INDEX IF NOT EXISTS mandal_directory_members_mandal_id_id_uidx
ON public.mandal_directory_members (mandal_id, id);

CREATE INDEX IF NOT EXISTS mandal_directory_members_birthday_idx
ON public.mandal_directory_members (mandal_id, date_of_birth)
WHERE active = true AND date_of_birth IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.birthday_notification_settings (
  mandal_id uuid PRIMARY KEY REFERENCES public.mandals(id) ON DELETE CASCADE,
  sms_enabled boolean NOT NULL DEFAULT false,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  send_hour integer NOT NULL DEFAULT 9 CHECK (send_hour BETWEEN 0 AND 23),
  message_template text,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.birthday_notification_settings (mandal_id)
SELECT id FROM public.mandals
ON CONFLICT (mandal_id) DO NOTHING;
ALTER TABLE public.birthday_notification_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.birthday_notification_settings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.birthday_notification_settings TO authenticated;

DROP POLICY IF EXISTS birthday_notification_settings_manager ON public.birthday_notification_settings;
CREATE POLICY birthday_notification_settings_manager
ON public.birthday_notification_settings FOR ALL TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));

CREATE TABLE IF NOT EXISTS public.birthday_notification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  directory_member_id uuid NOT NULL,
  notification_date date NOT NULL,
  channel text NOT NULL CHECK (channel IN ('SMS', 'IN_APP')),
  status text NOT NULL CHECK (status IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'SKIPPED')),
  provider_message_id text,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (directory_member_id, notification_date, channel),
  CONSTRAINT birthday_logs_member_mandal_fk
    FOREIGN KEY (mandal_id, directory_member_id)
    REFERENCES public.mandal_directory_members (mandal_id, id)
    ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS birthday_notification_logs_mandal_date_idx
ON public.birthday_notification_logs (mandal_id, notification_date DESC);
ALTER TABLE public.birthday_notification_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.birthday_notification_logs FROM anon, authenticated;
GRANT SELECT ON public.birthday_notification_logs TO authenticated;
GRANT ALL ON public.birthday_notification_logs TO service_role;

DROP POLICY IF EXISTS birthday_notification_logs_manager_read ON public.birthday_notification_logs;
CREATE POLICY birthday_notification_logs_manager_read
ON public.birthday_notification_logs FOR SELECT TO authenticated
USING (public.is_current_user_account_manager(mandal_id));

-- Program cross-links are structured data; only manager policies can modify programs.
ALTER TABLE public.programs
  ADD COLUMN IF NOT EXISTS related_links jsonb NOT NULL DEFAULT '[]'::jsonb;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'programs_related_links_array_check'
      AND conrelid = 'public.programs'::regclass
  ) THEN
    ALTER TABLE public.programs
      ADD CONSTRAINT programs_related_links_array_check
      CHECK (jsonb_typeof(related_links) = 'array');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.app_release_metadata (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  version text NOT NULL CHECK (length(btrim(version)) BETWEEN 1 AND 40),
  build_number integer NOT NULL CHECK (build_number > 0),
  release_channel text NOT NULL DEFAULT 'production' CHECK (release_channel IN ('staging', 'production')),
  release_notes text,
  apk_download_url text,
  minimum_supported_version text,
  is_mandatory boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  released_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mandal_id, release_channel, build_number)
);
ALTER TABLE public.app_release_metadata ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_release_metadata FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_release_metadata TO authenticated;
DROP POLICY IF EXISTS app_release_metadata_read ON public.app_release_metadata;
CREATE POLICY app_release_metadata_read
ON public.app_release_metadata FOR SELECT TO authenticated
USING (
  public.is_current_user_account_manager(mandal_id)
  OR (is_published = true AND public.is_current_user_program_reader(mandal_id))
);
DROP POLICY IF EXISTS app_release_metadata_manage ON public.app_release_metadata;
CREATE POLICY app_release_metadata_manage
ON public.app_release_metadata FOR ALL TO authenticated
USING (public.is_current_user_account_manager(mandal_id))
WITH CHECK (public.is_current_user_account_manager(mandal_id));

CREATE TABLE IF NOT EXISTS public.mandal_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notification_type text NOT NULL CHECK (length(btrim(notification_type)) BETWEEN 1 AND 60),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mandal_notifications_user_unread_idx
ON public.mandal_notifications (user_id, created_at DESC) WHERE read_at IS NULL;
ALTER TABLE public.mandal_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandal_notifications FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.mandal_notifications TO authenticated;
GRANT ALL ON public.mandal_notifications TO service_role;
DROP POLICY IF EXISTS mandal_notifications_own_read ON public.mandal_notifications;
CREATE POLICY mandal_notifications_own_read
ON public.mandal_notifications FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id));
DROP POLICY IF EXISTS mandal_notifications_own_update ON public.mandal_notifications;
CREATE POLICY mandal_notifications_own_update
ON public.mandal_notifications FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id))
WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_current_user_program_reader(mandal_id));
