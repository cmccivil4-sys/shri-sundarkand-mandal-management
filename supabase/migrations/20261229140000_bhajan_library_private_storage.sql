-- Private Supabase-backed Bhajan Library. No Google Drive dependency.
-- Admin/Co-Admin manage documents; approved Mandal readers can view published items in-app.
BEGIN;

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
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  )),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 52428800),
  file_name text,
  storage_path text NOT NULL,
  unicode_text text,
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  search_vector tsvector GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(first_line, '') || ' ' || coalesce(category, '') || ' ' || coalesce(language, ''))
  ) STORED,
  UNIQUE (mandal_id, storage_path)
);

ALTER TABLE public.bhajan_library_items
  ADD COLUMN IF NOT EXISTS unicode_text text;

ALTER TABLE public.bhajan_library_items
  DROP CONSTRAINT IF EXISTS bhajan_library_items_mime_type_check;
ALTER TABLE public.bhajan_library_items
  ADD CONSTRAINT bhajan_library_items_mime_type_check
  CHECK (mime_type IN (
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ));

DO $block$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bhajan_library_items'::regclass
      AND conname = 'bhajan_library_items_unicode_text_length_check'
  ) THEN
    ALTER TABLE public.bhajan_library_items
      ADD CONSTRAINT bhajan_library_items_unicode_text_length_check
      CHECK (unicode_text IS NULL OR length(unicode_text) <= 100000);
  END IF;
END;
$block$;

CREATE INDEX IF NOT EXISTS bhajan_library_published_idx
  ON public.bhajan_library_items (mandal_id, is_published, sort_order, title);
CREATE INDEX IF NOT EXISTS bhajan_library_items_search_idx
  ON public.bhajan_library_items USING gin (search_vector);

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
DROP POLICY IF EXISTS bhajan_library_manage_insert ON public.bhajan_library_items;
CREATE POLICY bhajan_library_manage_insert
  ON public.bhajan_library_items FOR INSERT TO authenticated
  WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS bhajan_library_manage_update ON public.bhajan_library_items;
CREATE POLICY bhajan_library_manage_update
  ON public.bhajan_library_items FOR UPDATE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id))
  WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS bhajan_library_manage_delete ON public.bhajan_library_items;
CREATE POLICY bhajan_library_manage_delete
  ON public.bhajan_library_items FOR DELETE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id));

CREATE TABLE IF NOT EXISTS public.bhajan_library_upload_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN (
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  )),
  expected_size_bytes bigint NOT NULL CHECK (expected_size_bytes > 0 AND expected_size_bytes <= 52428800),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mandal_id, storage_path)
);

ALTER TABLE public.bhajan_library_upload_sessions
  DROP CONSTRAINT IF EXISTS bhajan_library_upload_sessions_mime_type_check;
ALTER TABLE public.bhajan_library_upload_sessions
  ADD CONSTRAINT bhajan_library_upload_sessions_mime_type_check
  CHECK (mime_type IN (
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ));

ALTER TABLE public.bhajan_library_upload_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bhajan_library_upload_sessions FROM anon, authenticated;
GRANT ALL ON TABLE public.bhajan_library_upload_sessions TO service_role;

CREATE INDEX IF NOT EXISTS bhajan_library_upload_sessions_expiry_idx
  ON public.bhajan_library_upload_sessions (expires_at)
  WHERE consumed_at IS NULL;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'bhajan-library',
  'bhajan-library',
  false,
  52428800,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

COMMENT ON TABLE public.bhajan_library_items IS
  'Private Mandal Bhajan documents. Members and approved Users read published files through short-lived in-app links.';
COMMENT ON TABLE public.bhajan_library_upload_sessions IS
  'Service-role-only one-time upload sessions for private Bhajan Library files.';

COMMIT;
