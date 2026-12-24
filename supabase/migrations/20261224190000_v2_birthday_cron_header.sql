-- Use a dedicated header instead of Authorization so the Supabase gateway does not try to parse the cron secret as a JWT.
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
          'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'v2_birthday_cron_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 30000
      ) AS request_id;
    $job$
  );
END $$;
