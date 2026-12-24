-- Replace the cancelled Google Drive file pointer with private Supabase Storage.
ALTER TABLE public.bhajan_library_items
  DROP CONSTRAINT IF EXISTS bhajan_library_items_mandal_id_drive_file_id_key,
  DROP COLUMN IF EXISTS drive_file_id,
  ADD COLUMN IF NOT EXISTS storage_path text;
ALTER TABLE public.bhajan_library_items ALTER COLUMN storage_path SET NOT NULL;
ALTER TABLE public.bhajan_library_items
  ADD CONSTRAINT bhajan_library_items_mandal_id_storage_path_key UNIQUE (mandal_id, storage_path);
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('bhajan-library','bhajan-library',false,52428800,
  ARRAY['application/pdf','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain','application/rtf']::text[])
ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,public=false,
  file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
