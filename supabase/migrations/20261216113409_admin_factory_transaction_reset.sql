-- Admin-only factory cleanup for Jama (INCOME) and Kharch (EXPENSE) transactions.
-- Target: Staging first. This migration creates the RPC only; it does NOT execute a reset.
-- Scope: delete this Mandal's transactions and reset its receipt counter to 1.
-- Preserves: Programs, Monthly Archives, Members, Login Accounts, Mandal settings, PIN records,
--            and the append-only admin audit history.
-- Every reset requires an active Admin session, that Admin's six-digit PIN, backup confirmation,
--            and the exact phrase "RESET TRANSACTIONS".
-- The RPC is atomic: a failure rolls back transaction deletion, counter reset, and audit insertion.

BEGIN;

CREATE OR REPLACE FUNCTION public.reset_mandal_transactions(
  p_mandal_id uuid,
  p_pin text,
  p_backup_confirmed boolean,
  p_confirmation_phrase text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_pin public.admin_security_pins%ROWTYPE;
  v_deleted_total bigint := 0;
  v_deleted_income bigint := 0;
  v_deleted_expense bigint := 0;
  v_deleted_other bigint := 0;
  v_previous_counter bigint;
  v_actor_email text;
BEGIN
  -- Require an authenticated user and explicit safeguards before any destructive work.
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_mandal_id IS NULL THEN
    RAISE EXCEPTION 'A valid Mandal is required.';
  END IF;

  IF p_backup_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Backup confirmation is required before Factory Reset.';
  END IF;

  IF p_confirmation_phrase IS DISTINCT FROM 'RESET TRANSACTIONS' THEN
    RAISE EXCEPTION 'The confirmation phrase does not match.';
  END IF;

  -- Serialize reset operations for this Mandal and re-check active Admin membership
  -- while holding a row lock so a concurrent role deactivation cannot race the reset.
  PERFORM 1
  FROM public.mandals
  WHERE id = p_mandal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mandal not found.';
  END IF;

  PERFORM 1
  FROM public.mandal_members
  WHERE mandal_id = p_mandal_id
    AND user_id = v_user_id
    AND role = 'admin'
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Access denied: active Mandal administrator required.';
  END IF;

  -- Verify the PIN belonging to this authenticated Admin and Mandal.
  SELECT *
  INTO v_pin
  FROM public.admin_security_pins
  WHERE mandal_id = p_mandal_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.admin_security_pin_events (mandal_id, user_id, event_type)
    VALUES (p_mandal_id, v_user_id, 'pin_failed');
    RETURN jsonb_build_object('success', false, 'code', 'PIN_NOT_CONFIGURED');
  END IF;

  IF v_pin.locked_until IS NOT NULL AND v_pin.locked_until > now() THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'PIN_LOCKED',
      'locked_until', v_pin.locked_until
    );
  END IF;

  IF p_pin IS NULL
     OR p_pin !~ '^[0-9]{6}$'
     OR extensions.crypt(p_pin, v_pin.pin_hash) <> v_pin.pin_hash THEN
    UPDATE public.admin_security_pins
    SET failed_attempts = failed_attempts + 1,
        locked_until = CASE
          WHEN failed_attempts + 1 >= 5 THEN now() + interval '15 minutes'
          ELSE locked_until
        END,
        updated_at = now()
    WHERE mandal_id = p_mandal_id
      AND user_id = v_user_id;

    INSERT INTO public.admin_security_pin_events (mandal_id, user_id, event_type)
    VALUES (p_mandal_id, v_user_id, 'pin_failed');

    RETURN jsonb_build_object('success', false, 'code', 'INVALID_PIN');
  END IF;

  UPDATE public.admin_security_pins
  SET failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE mandal_id = p_mandal_id
    AND user_id = v_user_id;

  INSERT INTO public.admin_security_pin_events (mandal_id, user_id, event_type)
  VALUES (p_mandal_id, v_user_id, 'pin_verified');

  -- Capture counts before deletion for the immutable audit record and UI result.
  SELECT
    count(*)::bigint,
    count(*) FILTER (WHERE tx_type = 'INCOME')::bigint,
    count(*) FILTER (WHERE tx_type = 'EXPENSE')::bigint
  INTO v_deleted_total, v_deleted_income, v_deleted_expense
  FROM public.transactions
  WHERE mandal_id = p_mandal_id;

  v_deleted_other := v_deleted_total - v_deleted_income - v_deleted_expense;

  SELECT next_counter
  INTO v_previous_counter
  FROM public.receipt_counters
  WHERE mandal_id = p_mandal_id
  FOR UPDATE;

  -- Delete only ledger transactions for this Mandal. Programs and archived snapshots
  -- are intentionally preserved; no other Mandal can be affected.
  DELETE FROM public.transactions
  WHERE mandal_id = p_mandal_id;

  GET DIAGNOSTICS v_deleted_total = ROW_COUNT;

  -- Restart receipt numbering at 1, creating the counter row if it did not exist.
  INSERT INTO public.receipt_counters (mandal_id, next_counter)
  VALUES (p_mandal_id, 1)
  ON CONFLICT (mandal_id)
  DO UPDATE SET next_counter = 1;

  SELECT email
  INTO v_actor_email
  FROM auth.users
  WHERE id = v_user_id;

  -- Append-only audit entry; never delete or update prior audit history.
  INSERT INTO public.admin_audit_log (
    mandal_id,
    actor_user_id,
    actor_email,
    action,
    details
  ) VALUES (
    p_mandal_id,
    v_user_id,
    v_actor_email,
    'FACTORY_RESET_TRANSACTIONS',
    jsonb_build_object(
      'deleted_transactions', v_deleted_total,
      'deleted_income_transactions', v_deleted_income,
      'deleted_expense_transactions', v_deleted_expense,
      'deleted_other_type_transactions', v_deleted_other,
      'previous_receipt_next_counter', v_previous_counter,
      'new_receipt_next_counter', 1,
      'backup_confirmed', true,
      'confirmation_phrase', 'RESET TRANSACTIONS',
      'preserved', jsonb_build_array(
        'programs',
        'monthly_archives',
        'mandal_members',
        'login_accounts',
        'mandal_settings',
        'admin_audit_log'
      )
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'deleted_transactions', v_deleted_total,
    'deleted_income_transactions', v_deleted_income,
    'deleted_expense_transactions', v_deleted_expense,
    'deleted_other_type_transactions', v_deleted_other,
    'previous_receipt_next_counter', v_previous_counter,
    'new_receipt_next_counter', 1
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reset_mandal_transactions(uuid, text, boolean, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_mandal_transactions(uuid, text, boolean, text)
  TO authenticated;

COMMENT ON FUNCTION public.reset_mandal_transactions(uuid, text, boolean, text) IS
  'Admin-only atomic Factory Reset for one Mandal: verifies the caller''s PIN and confirmations, deletes only transactions, resets receipt numbering to 1, and appends an immutable audit entry. Does not execute until explicitly called by the application.';

COMMIT;
