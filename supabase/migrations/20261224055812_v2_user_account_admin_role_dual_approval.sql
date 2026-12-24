-- Prevent the direct user-account role RPC from bypassing the dual-admin approval workflow.
DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$
  -- Co-Admins can manage ordinary Member/User accounts, but cannot grant,
  -- modify, or remove Admin/Co-Admin privileges.
  IF v_actor_role = 'sub_admin'
$old$;
  v_new text := $new$
  -- Admin promotion/removal must use the separate dual-admin approval workflow.
  IF p_role = 'admin' THEN
    RAISE EXCEPTION 'Admin promotion must use the dual-admin approval workflow.';
  END IF;
  IF v_previous_role = 'admin' AND p_role <> 'admin' THEN
    RAISE EXCEPTION 'Admin removal must use the dual-admin approval workflow.';
  END IF;

  -- Co-Admins can manage ordinary Member/User accounts, but cannot grant,
  -- modify, or remove Admin/Co-Admin privileges.
  IF v_actor_role = 'sub_admin'
$new$;
BEGIN
  SELECT pg_get_functiondef(p.oid)
    INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'set_mandal_user_account_role'
    AND p.prokind = 'f'
    AND pg_get_function_identity_arguments(p.oid) = 'p_mandal_id uuid, p_target_user_id uuid, p_role text';

  IF v_definition IS NULL OR position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected set_mandal_user_account_role definition was not found; aborting safely.';
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END;
$migration$;
