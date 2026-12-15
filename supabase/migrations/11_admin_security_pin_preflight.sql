-- 11_admin_security_pin_preflight.sql
-- Per-admin PIN protection for the future factory-reset workflow.
-- This migration deliberately adds NO data-deletion or reset RPC.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.admin_security_pins (
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mandal_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.admin_security_pin_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('pin_set', 'pin_changed', 'pin_verified', 'pin_failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_security_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_security_pin_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_security_pins, public.admin_security_pin_events FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_admin_security_pin_status(p_mandal_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal administrator required.';
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.admin_security_pins AS pins
    WHERE pins.mandal_id = p_mandal_id AND pins.user_id = auth.uid()
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_admin_security_pin(
  p_mandal_id uuid,
  p_new_pin text,
  p_current_pin text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing public.admin_security_pins%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal administrator required.';
  END IF;
  IF p_new_pin IS NULL OR p_new_pin !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'PIN must contain exactly six digits.';
  END IF;

  SELECT * INTO v_existing
  FROM public.admin_security_pins
  WHERE mandal_id = p_mandal_id AND user_id = v_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.locked_until IS NOT NULL AND v_existing.locked_until > now() THEN
      RETURN false;
    END IF;

    IF p_current_pin IS NULL
       OR p_current_pin !~ '^[0-9]{6}$'
       OR extensions.crypt(p_current_pin, v_existing.pin_hash) <> v_existing.pin_hash THEN
      UPDATE public.admin_security_pins
      SET failed_attempts = failed_attempts + 1,
          locked_until = CASE WHEN failed_attempts + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END,
          updated_at = now()
      WHERE mandal_id = p_mandal_id AND user_id = v_user_id;
      INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
      VALUES (p_mandal_id, v_user_id, 'pin_failed');
      RETURN false;
    END IF;

    UPDATE public.admin_security_pins
    SET pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf', 12)),
        failed_attempts = 0, locked_until = NULL, updated_at = now()
    WHERE mandal_id = p_mandal_id AND user_id = v_user_id;
    INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
    VALUES (p_mandal_id, v_user_id, 'pin_changed');
    RETURN true;
  END IF;

  INSERT INTO public.admin_security_pins(mandal_id, user_id, pin_hash)
  VALUES (p_mandal_id, v_user_id, extensions.crypt(p_new_pin, extensions.gen_salt('bf', 12)));
  INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
  VALUES (p_mandal_id, v_user_id, 'pin_set');
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.verify_admin_security_pin(p_mandal_id uuid, p_pin text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing public.admin_security_pins%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal administrator required.';
  END IF;

  SELECT * INTO v_existing
  FROM public.admin_security_pins
  WHERE mandal_id = p_mandal_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
    VALUES (p_mandal_id, v_user_id, 'pin_failed');
    RETURN false;
  END IF;

  IF v_existing.locked_until IS NOT NULL AND v_existing.locked_until > now() THEN
    RETURN false;
  END IF;

  IF p_pin IS NOT NULL AND p_pin ~ '^[0-9]{6}$'
     AND extensions.crypt(p_pin, v_existing.pin_hash) = v_existing.pin_hash THEN
    UPDATE public.admin_security_pins
    SET failed_attempts = 0, locked_until = NULL, updated_at = now()
    WHERE mandal_id = p_mandal_id AND user_id = v_user_id;
    INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
    VALUES (p_mandal_id, v_user_id, 'pin_verified');
    RETURN true;
  END IF;

  UPDATE public.admin_security_pins
  SET failed_attempts = failed_attempts + 1,
      locked_until = CASE WHEN failed_attempts + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END,
      updated_at = now()
  WHERE mandal_id = p_mandal_id AND user_id = v_user_id;
  INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
  VALUES (p_mandal_id, v_user_id, 'pin_failed');
  RETURN false;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_admin_security_pin_status(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_admin_security_pin(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_admin_security_pin(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_security_pin_status(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_admin_security_pin(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_admin_security_pin(uuid, text) TO authenticated;

COMMIT;
