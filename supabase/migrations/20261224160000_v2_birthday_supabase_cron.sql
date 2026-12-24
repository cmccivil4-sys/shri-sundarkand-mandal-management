-- Version 2.0 Part 1E: Staging-only hourly Supabase Cron invocation for birthday reminders.
-- Vault values are provisioned per environment; no credentials are embedded in this migration.

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.verify_birthday_cron_secret(p_secret text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_secret IS NOT NULL AND EXISTS (
    SELECT 1
    FROM vault.decrypted_secrets s
    WHERE s.name = 'v2_birthday_cron_secret'
      AND s.decrypted_secret = p_secret
  );
$$;
REVOKE ALL ON FUNCTION public.verify_birthday_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_birthday_cron_secret(text) TO service_role;

DO $$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id
  FROM cron.job
  WHERE jobname = 'v2-birthday-notifications-hourly';
  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  PERFORM cron.schedule(
    'v2-birthday-notifications-hourly',
    '0 * * * *',
    $job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'v2_project_url')
          || '/functions/v1/birthday-notifications',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'v2_publishable_key'),
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'v2_birthday_cron_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 30000
      ) AS request_id;
    $job$
  );
END $$;
