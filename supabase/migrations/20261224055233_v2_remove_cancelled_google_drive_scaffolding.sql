-- Remove the now-unused Google Drive OAuth scaffolding after the Drive integration was cancelled.
-- Both tables were verified empty and had no inbound foreign keys or remaining public-function references.
DROP TABLE IF EXISTS public.google_drive_oauth_states;
DROP TABLE IF EXISTS public.mandal_google_drive_connections;
