ALTER TABLE public.google_drive_oauth_states
  ADD COLUMN IF NOT EXISTS redirect_url text;