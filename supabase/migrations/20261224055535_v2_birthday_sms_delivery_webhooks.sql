-- Store per-message webhook tokens privately and retain Brevo transactional SMS delivery events.
CREATE TABLE IF NOT EXISTS public.birthday_notification_sms_webhook_tokens (
  log_id uuid PRIMARY KEY REFERENCES public.birthday_notification_logs(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.birthday_notification_sms_webhook_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.birthday_notification_sms_webhook_tokens FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.birthday_notification_sms_webhook_tokens TO service_role;

CREATE TABLE IF NOT EXISTS public.birthday_notification_sms_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  log_id uuid NOT NULL REFERENCES public.birthday_notification_logs(id) ON DELETE CASCADE,
  provider_message_id text,
  event_type text NOT NULL,
  mapped_status text CHECK (mapped_status IN ('SENT','DELIVERED','FAILED','SKIPPED')),
  event_at timestamptz NOT NULL,
  reason text,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (log_id, event_type, event_at)
);
ALTER TABLE public.birthday_notification_sms_events ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.birthday_notification_sms_events FROM anon, authenticated;
GRANT SELECT ON TABLE public.birthday_notification_sms_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.birthday_notification_sms_events TO service_role;
CREATE POLICY birthday_sms_events_manager_read
  ON public.birthday_notification_sms_events
  FOR SELECT TO authenticated
  USING (public.is_current_user_account_manager(mandal_id));

CREATE INDEX IF NOT EXISTS birthday_sms_events_log_time_idx
  ON public.birthday_notification_sms_events (log_id, event_at DESC);
CREATE INDEX IF NOT EXISTS birthday_sms_webhook_tokens_expiry_idx
  ON public.birthday_notification_sms_webhook_tokens (expires_at);
