-- Phase 1: per-user PIN availability and server-side destructive-action verification.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_user_security_pin_status(p_mandal_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_member(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal member required.';
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.admin_security_pins AS pins
    WHERE pins.mandal_id = p_mandal_id
      AND pins.user_id = auth.uid()
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_user_security_pin(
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
  v_next_attempts integer;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_current_member(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal member required.';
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
      v_next_attempts := CASE
        WHEN v_existing.locked_until IS NOT NULL AND v_existing.locked_until <= now() THEN 1
        ELSE v_existing.failed_attempts + 1
      END;

      UPDATE public.admin_security_pins
      SET failed_attempts = v_next_attempts,
          locked_until = CASE WHEN v_next_attempts >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
          updated_at = now()
      WHERE mandal_id = p_mandal_id AND user_id = v_user_id;

      INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
      VALUES (p_mandal_id, v_user_id, 'pin_failed');

      RETURN false;
    END IF;

    UPDATE public.admin_security_pins
    SET pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf', 12)),
        failed_attempts = 0,
        locked_until = NULL,
        updated_at = now()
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

CREATE OR REPLACE FUNCTION public.verify_user_security_pin(p_mandal_id uuid, p_pin text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing public.admin_security_pins%ROWTYPE;
  v_next_attempts integer;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_current_member(p_mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Mandal member required.';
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
    SET failed_attempts = 0,
        locked_until = NULL,
        updated_at = now()
    WHERE mandal_id = p_mandal_id AND user_id = v_user_id;

    INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
    VALUES (p_mandal_id, v_user_id, 'pin_verified');

    RETURN true;
  END IF;

  v_next_attempts := CASE
    WHEN v_existing.locked_until IS NOT NULL AND v_existing.locked_until <= now() THEN 1
    ELSE v_existing.failed_attempts + 1
  END;

  UPDATE public.admin_security_pins
  SET failed_attempts = v_next_attempts,
      locked_until = CASE WHEN v_next_attempts >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
      updated_at = now()
  WHERE mandal_id = p_mandal_id AND user_id = v_user_id;

  INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
  VALUES (p_mandal_id, v_user_id, 'pin_failed');

  RETURN false;
END;
$function$;

-- Also apply the expired-cooldown failed_attempts reset fix to admin-only preflight RPCs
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
  v_next_attempts integer;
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
      v_next_attempts := CASE
        WHEN v_existing.locked_until IS NOT NULL AND v_existing.locked_until <= now() THEN 1
        ELSE v_existing.failed_attempts + 1
      END;

      UPDATE public.admin_security_pins
      SET failed_attempts = v_next_attempts,
          locked_until = CASE WHEN v_next_attempts >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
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
  v_next_attempts integer;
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

  v_next_attempts := CASE
    WHEN v_existing.locked_until IS NOT NULL AND v_existing.locked_until <= now() THEN 1
    ELSE v_existing.failed_attempts + 1
  END;

  UPDATE public.admin_security_pins
  SET failed_attempts = v_next_attempts,
      locked_until = CASE WHEN v_next_attempts >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
      updated_at = now()
  WHERE mandal_id = p_mandal_id AND user_id = v_user_id;
  INSERT INTO public.admin_security_pin_events(mandal_id, user_id, event_type)
  VALUES (p_mandal_id, v_user_id, 'pin_failed');
  RETURN false;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_user_security_pin_status(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_user_security_pin(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_user_security_pin(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_security_pin_status(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_security_pin(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_user_security_pin(uuid, text) TO authenticated;

-- Consume a fresh PIN verification exactly once. Authenticated callers may
-- consume only their own proof; the trusted account-management Edge Function
-- may consume the actor's proof after its JWT/role checks.
CREATE OR REPLACE FUNCTION public.consume_recent_user_pin(
  p_mandal_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_event_id uuid;
  v_event_type text;
  v_event_created_at timestamptz;
BEGIN
  IF p_mandal_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Mandal and user are required for PIN verification.';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF auth.uid() IS NULL OR auth.uid() <> p_user_id
       OR NOT public.is_current_user_account_manager(p_mandal_id) THEN
      RAISE EXCEPTION 'Access denied: the caller may consume only their own Admin/Co-Admin PIN verification.';
    END IF;
  END IF;

  SELECT id, event_type, created_at
    INTO v_event_id, v_event_type, v_event_created_at
  FROM public.admin_security_pin_events
  WHERE mandal_id = p_mandal_id AND user_id = p_user_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND OR v_event_type <> 'pin_verified'
     OR v_event_created_at < now() - interval '2 minutes' THEN
    RAISE EXCEPTION 'A fresh PIN verification is required before this deletion or cancellation.';
  END IF;

  DELETE FROM public.admin_security_pin_events
  WHERE id = v_event_id AND mandal_id = p_mandal_id AND user_id = p_user_id;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_recent_user_pin(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_recent_user_pin(uuid, uuid) TO authenticated, service_role;

-- Enforce PIN verification even when a caller bypasses the app UI and sends
-- a direct DELETE request to Supabase.
CREATE OR REPLACE FUNCTION public.enforce_recent_pin_before_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.is_current_user_account_manager(OLD.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: active Admin or Co-Admin required.';
  END IF;

  PERFORM public.consume_recent_user_pin(OLD.mandal_id, auth.uid());
  RETURN OLD;
END;
$function$;

DROP TRIGGER IF EXISTS trg_programs_require_recent_pin_delete ON public.programs;
CREATE TRIGGER trg_programs_require_recent_pin_delete
BEFORE DELETE ON public.programs
FOR EACH ROW EXECUTE FUNCTION public.enforce_recent_pin_before_delete();

DROP TRIGGER IF EXISTS trg_directory_members_require_recent_pin_delete ON public.mandal_directory_members;
CREATE TRIGGER trg_directory_members_require_recent_pin_delete
BEFORE DELETE ON public.mandal_directory_members
FOR EACH ROW EXECUTE FUNCTION public.enforce_recent_pin_before_delete();



CREATE OR REPLACE FUNCTION public.cancel_mandal_transaction(p_transaction_id uuid, p_cancel_reason text)
 RETURNS transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_old public.transactions;
  v_new public.transactions;
  v_caller_email text;
  v_pin_event_id uuid;
  v_pin_event_type text;
  v_pin_event_created_at timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_cancel_reason IS NULL OR length(btrim(p_cancel_reason)) = 0 THEN
    RAISE EXCEPTION 'Cancellation reason is mandatory.';
  END IF;

  SELECT * INTO v_old FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF NOT public.is_current_user_account_manager(v_old.mandal_id) THEN
    RAISE EXCEPTION 'Access denied: only Admins or Co-Admins may cancel transactions.';
  END IF;
  -- Require and consume the caller's fresh, one-time PIN verification.
  PERFORM public.consume_recent_user_pin(v_old.mandal_id, auth.uid());


  IF v_old.cancelled THEN
    RAISE EXCEPTION 'Transaction is already cancelled.';
  END IF;

  UPDATE public.transactions
  SET cancelled = true,
      cancel_reason = btrim(p_cancel_reason),
      cancelled_at = now(),
      cancelled_by = auth.uid(),
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = v_old.id
  RETURNING * INTO v_new;

  SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_audit_log (
    mandal_id, actor_user_id, actor_email, action, details
  ) VALUES (
    v_old.mandal_id,
    auth.uid(),
    v_caller_email,
    'TRANSACTION_CANCELLED',
    jsonb_build_object(
      'transaction_id', v_old.id,
      'tx_type', v_old.tx_type,
      'amount', v_old.amount,
      'receipt_number', v_old.receipt_number,
      'cancel_reason', btrim(p_cancel_reason)
    )
  );

  RETURN v_new;
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_mandal_access_member(p_mandal_id uuid, p_target_user_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_target public.mandal_members%ROWTYPE; v_caller_email text; v_target_email text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
 IF NOT public.is_main_admin(p_mandal_id) THEN
  RAISE EXCEPTION 'Access denied: only the main administrator may permanently delete Mandal access members.';
 END IF;
 PERFORM public.consume_recent_user_pin(p_mandal_id, auth.uid());
 IF p_target_user_id IS NULL OR p_target_user_id=auth.uid() THEN
  RAISE EXCEPTION 'Main administrator cannot delete their own account.';
 END IF;
 PERFORM 1 FROM public.mandals WHERE id=p_mandal_id FOR UPDATE;
 SELECT * INTO v_target FROM public.mandal_members
  WHERE mandal_id=p_mandal_id AND user_id=p_target_user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Member record not found.'; END IF;
 SELECT email INTO v_caller_email FROM auth.users WHERE id=auth.uid();
 SELECT email INTO v_target_email FROM auth.users WHERE id=p_target_user_id;
 UPDATE public.admin_approvals SET status='WITHDRAWN',
  rejection_reason='Member deleted by main administrator',completed_at=now()
  WHERE mandal_id=p_mandal_id AND status='PENDING'
   AND (target_user_id=p_target_user_id OR requested_by=p_target_user_id);
 UPDATE public.registration_approval_requests SET status='WITHDRAWN',
  rejection_reason='Member deleted by main administrator',reviewed_at=now(),
  reviewed_by=auth.uid(),assigned_role=NULL
  WHERE mandal_id=p_mandal_id AND user_id=p_target_user_id AND status='PENDING';
 DELETE FROM public.admin_security_pins WHERE mandal_id=p_mandal_id AND user_id=p_target_user_id;
 DELETE FROM public.mandal_members WHERE id=v_target.id;
 INSERT INTO public.admin_audit_log(mandal_id,actor_user_id,target_user_id,actor_email,target_email,action,details)
 VALUES(p_mandal_id,auth.uid(),p_target_user_id,v_caller_email,v_target_email,'MEMBER_DELETED',
  jsonb_build_object('previous_role',v_target.role,'was_active',v_target.is_active,'reason',NULLIF(btrim(p_reason),'')));
 RETURN true;
END;
$function$;

-- Protect the PIN and destructive-action contract.
DO $phase1_pin_check$
BEGIN
  IF to_regprocedure('public.verify_user_security_pin(uuid,text)') IS NULL
     OR to_regprocedure('public.set_user_security_pin(uuid,text,text)') IS NULL
     OR to_regprocedure('public.get_user_security_pin_status(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Per-user PIN RPCs are missing';
  END IF;

  IF has_function_privilege('anon', 'public.verify_user_security_pin(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.consume_recent_user_pin(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute PIN verification RPCs';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.verify_user_security_pin(uuid,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.consume_recent_user_pin(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated is missing required PIN RPC access';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.programs'::regclass
      AND tgname = 'trg_programs_require_recent_pin_delete'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.mandal_directory_members'::regclass
      AND tgname = 'trg_directory_members_require_recent_pin_delete'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'PIN-protected deletion triggers are missing';
  END IF;

  IF pg_get_functiondef('public.cancel_mandal_transaction(uuid,text)'::regprocedure)
       NOT ILIKE '%consume_recent_user_pin%' THEN
    RAISE EXCEPTION 'Transaction cancellation is missing server-side PIN enforcement';
  END IF;
  IF pg_get_functiondef('public.delete_mandal_access_member(uuid,uuid,text)'::regprocedure)
       NOT ILIKE '%consume_recent_user_pin%' THEN
    RAISE EXCEPTION 'Mandal account-member deletion is missing server-side PIN enforcement';
  END IF;
END;
$phase1_pin_check$;


COMMIT;
