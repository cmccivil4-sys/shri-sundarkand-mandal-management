-- 20261223150000_restore_cancelled_transaction_delete_rpc.sql
-- Re-applies the hardened cancellation cleanup RPC to Production, where the
-- legacy timestamped migration was missing from migration history.
-- Purpose: Admin-only hardened RPC to permanently delete ONLY cancelled
-- transactions for the authenticated Admin's active Mandal, with fresh,
-- one-time PIN verification and immutable audit logging.
-- Note: Renamed from duplicate prefix 14_delete_cancelled_transactions.sql to a
-- unique timestamp so 14_user_accounts_management.sql history remains intact.

BEGIN;

CREATE OR REPLACE FUNCTION public.delete_cancelled_transactions(
  p_mandal_id uuid,
  p_transaction_ids uuid[] DEFAULT NULL,
  p_delete_all boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_actor_email text;
  v_pin_event_id uuid;
  v_pin_event_type text;
  v_pin_event_created_at timestamptz;
  v_deleted_total bigint := 0;
  v_deleted_income bigint := 0;
  v_deleted_expense bigint := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_mandal_id IS NULL THEN
    RAISE EXCEPTION 'A valid Mandal is required.';
  END IF;

  IF NOT p_delete_all AND (p_transaction_ids IS NULL OR cardinality(p_transaction_ids) = 0) THEN
    RAISE EXCEPTION 'Select at least one cancelled transaction or specify delete_all.';
  END IF;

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

  -- Require a fresh, successful, one-time PIN verification by this same admin.
  -- verify_user_security_pin() writes this event after checking the member's PIN.
  SELECT id, event_type, created_at
  INTO v_pin_event_id, v_pin_event_type, v_pin_event_created_at
  FROM public.admin_security_pin_events
  WHERE mandal_id = p_mandal_id
    AND user_id = v_user_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND
     OR v_pin_event_type <> 'pin_verified'
     OR v_pin_event_created_at < now() - interval '2 minutes' THEN
    RAISE EXCEPTION 'A fresh Admin PIN verification is required before deleting cancelled transactions.';
  END IF;

  -- Consume the proof so it cannot be replayed for another deletion.
  DELETE FROM public.admin_security_pin_events
  WHERE id = v_pin_event_id
    AND mandal_id = p_mandal_id
    AND user_id = v_user_id;

  IF p_delete_all THEN
    WITH deleted AS (
      DELETE FROM public.transactions
      WHERE mandal_id = p_mandal_id
        AND cancelled = true
      RETURNING tx_type
    )
    SELECT
      count(*)::bigint,
      count(*) FILTER (WHERE tx_type = 'INCOME')::bigint,
      count(*) FILTER (WHERE tx_type = 'EXPENSE')::bigint
    INTO v_deleted_total, v_deleted_income, v_deleted_expense
    FROM deleted;
  ELSE
    WITH deleted AS (
      DELETE FROM public.transactions
      WHERE mandal_id = p_mandal_id
        AND cancelled = true
        AND id = ANY(p_transaction_ids)
      RETURNING tx_type
    )
    SELECT
      count(*)::bigint,
      count(*) FILTER (WHERE tx_type = 'INCOME')::bigint,
      count(*) FILTER (WHERE tx_type = 'EXPENSE')::bigint
    INTO v_deleted_total, v_deleted_income, v_deleted_expense
    FROM deleted;
  END IF;

  SELECT email
  INTO v_actor_email
  FROM auth.users
  WHERE id = v_user_id;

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
    'CANCELLED_TRANSACTIONS_DELETED',
    jsonb_build_object(
      'mode', CASE WHEN p_delete_all THEN 'DELETE_ALL_CANCELLED' ELSE 'CUSTOM_DELETE_CANCELLED' END,
      'deleted_total', v_deleted_total,
      'deleted_income', v_deleted_income,
      'deleted_expense', v_deleted_expense,
      'pin_verified', true
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'deleted_total', v_deleted_total,
    'deleted_income', v_deleted_income,
    'deleted_expense', v_deleted_expense
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_cancelled_transactions(uuid, uuid[], boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_cancelled_transactions(uuid, uuid[], boolean)
  TO authenticated;

COMMENT ON FUNCTION public.delete_cancelled_transactions(uuid, uuid[], boolean) IS
  'Admin-only atomic deletion of cancelled transactions for one Mandal. Requires and consumes a fresh successful PIN verification event; active transactions are never deleted.';

COMMIT;
