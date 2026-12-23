-- Phase 1: consume all outstanding PIN proofs to prevent replay.
BEGIN;

-- Consume every outstanding successful PIN proof after validating the
-- newest event. This prevents an older unconsumed verification from being
-- replayed for a second destructive action.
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
  WHERE mandal_id = p_mandal_id
    AND user_id = p_user_id
    AND event_type = 'pin_verified';

  RETURN true;
END;
$function$;



CREATE OR REPLACE FUNCTION public.delete_cancelled_transactions(p_mandal_id uuid, p_transaction_ids uuid[] DEFAULT NULL::uuid[], p_delete_all boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_actor_email text;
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

  PERFORM public.consume_recent_user_pin(p_mandal_id, v_user_id);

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

CREATE OR REPLACE FUNCTION public.delete_cloud_backup_manifest(p_mandal_id uuid, p_backup_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_actor_email text;
  v_storage_path text;
  v_file_name text;
  v_sha256 text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_mandal_id IS NULL OR p_backup_id IS NULL THEN
    RAISE EXCEPTION 'Valid Mandal and backup IDs are required.';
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

  PERFORM public.consume_recent_user_pin(p_mandal_id, v_user_id);

  DELETE FROM public.mandal_backup_runs
  WHERE id = p_backup_id
    AND mandal_id = p_mandal_id
    AND verified = true
  RETURNING storage_path, file_name, sha256
  INTO v_storage_path, v_file_name, v_sha256;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verified backup record not found for this Mandal.';
  END IF;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = v_user_id;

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
    'CLOUD_BACKUP_DELETED',
    jsonb_build_object(
      'backup_id', p_backup_id,
      'file_name', v_file_name,
      'storage_path', v_storage_path,
      'sha256', v_sha256,
      'pin_verified', true
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'id', p_backup_id,
    'file_name', v_file_name,
    'storage_path', v_storage_path
  );
END;
$function$;

DO $pin_replay_check$
BEGIN
  IF pg_get_functiondef('public.delete_cancelled_transactions(uuid,uuid[],boolean)'::regprocedure)
       NOT ILIKE '%consume_recent_user_pin%'
     OR pg_get_functiondef('public.delete_cloud_backup_manifest(uuid,uuid)'::regprocedure)
       NOT ILIKE '%consume_recent_user_pin%' THEN
    RAISE EXCEPTION 'All existing Admin PIN-protected delete RPCs must use the one-time PIN consumer';
  END IF;
END;
$pin_replay_check$;


COMMIT;
