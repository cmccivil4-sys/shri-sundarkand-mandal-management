-- Version 2.0 backend security: make the service-only/no-policy design explicit.
-- These tables intentionally have no client RLS policies. Access is mediated by
-- narrowly scoped SECURITY DEFINER routines (PIN data) or service-role Edge Functions.
-- Do not add authenticated/anon policies to these tables without a separate security review.

REVOKE ALL PRIVILEGES ON TABLE
  public.admin_security_pin_events,
  public.admin_security_pins,
  public.bhajan_library_upload_sessions,
  public.birthday_notification_sms_webhook_tokens
FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.admin_security_pin_events IS
  'Private PIN audit events. No direct API-role access; security-definer routines only.';
COMMENT ON TABLE public.admin_security_pins IS
  'Private per-user PIN hashes and lockout state. No direct API-role access; security-definer routines only.';
COMMENT ON TABLE public.bhajan_library_upload_sessions IS
  'Service-role-only upload session state. No anon/authenticated table access.';
COMMENT ON TABLE public.birthday_notification_sms_webhook_tokens IS
  'Service-role-only SMS webhook token state. No anon/authenticated table access.';
