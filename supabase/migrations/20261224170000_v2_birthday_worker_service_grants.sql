-- Service-role read grants required by the scheduled birthday Edge Function.
GRANT SELECT ON public.birthday_notification_settings TO service_role;
GRANT SELECT ON public.mandal_directory_members TO service_role;
GRANT SELECT ON public.mandal_members TO service_role;
GRANT SELECT ON public.mandals TO service_role;
