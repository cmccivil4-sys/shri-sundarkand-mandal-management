CREATE TABLE IF NOT EXISTS public.bhajan_library_upload_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN (
    'application/pdf','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain','application/rtf'
  )),
  expected_size_bytes bigint NOT NULL CHECK (expected_size_bytes > 0 AND expected_size_bytes <= 52428800),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mandal_id, storage_path)
);
ALTER TABLE public.bhajan_library_upload_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bhajan_library_upload_sessions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bhajan_library_upload_sessions TO service_role;
CREATE INDEX IF NOT EXISTS bhajan_library_upload_sessions_expiry_idx
  ON public.bhajan_library_upload_sessions (expires_at) WHERE consumed_at IS NULL;
