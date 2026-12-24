SELECT cron.schedule(
  'v2-maintenance-cleanup-hourly',
  '15 * * * *',
  $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'v2_project_url')
        || '/functions/v1/maintenance-cleanup',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'v2_publishable_key'),
        'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'v2_birthday_cron_secret')
      ),
      body := '{"task":"hourly-cleanup"}'::jsonb,
      timeout_milliseconds := 30000
    ) AS request_id;
  $job$
);
