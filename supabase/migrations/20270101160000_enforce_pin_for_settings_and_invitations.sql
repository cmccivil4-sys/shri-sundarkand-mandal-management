-- Enforce the one-time PIN proof for the remaining UI-gated settings
-- and invitation RPCs. Keep the original role/business checks in private
-- implementations and consume proof in the same transaction as each mutation.
BEGIN;

ALTER FUNCTION public.upsert_mandal_settings(
  uuid, text, text, text, text, text, text, boolean, boolean
) RENAME TO upsert_mandal_settings_without_pin;
ALTER FUNCTION public.invite_member_to_mandal(
  uuid, citext, text, text, timestamptz
) RENAME TO invite_member_to_mandal_without_pin;
ALTER FUNCTION public.revoke_invitation(uuid)
  RENAME TO revoke_invitation_without_pin;

REVOKE ALL ON FUNCTION public.upsert_mandal_settings_without_pin(
  uuid, text, text, text, text, text, text, boolean, boolean
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.invite_member_to_mandal_without_pin(
  uuid, citext, text, text, timestamptz
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_invitation_without_pin(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.upsert_mandal_settings(
  p_mandal_id uuid,
  p_mandal_name text,
  p_registration_number text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_currency_symbol text DEFAULT '₹',
  p_default_payment_mode text DEFAULT 'CASH',
  p_default_scope text DEFAULT 'REGULAR',
  p_show_cancelled_in_reports boolean DEFAULT true,
  p_include_payment_breakdown_in_export boolean DEFAULT true
)
RETURNS public.mandal_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  PERFORM public.consume_recent_user_pin(p_mandal_id, auth.uid());
  RETURN public.upsert_mandal_settings_without_pin(
    p_mandal_id, p_mandal_name, p_registration_number, p_address,
    p_currency_symbol, p_default_payment_mode, p_default_scope,
    p_show_cancelled_in_reports, p_include_payment_breakdown_in_export
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.invite_member_to_mandal(
  p_mandal_id uuid,
  p_email citext,
  p_role text,
  p_token_hash text,
  p_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  PERFORM public.consume_recent_user_pin(p_mandal_id, auth.uid());
  RETURN public.invite_member_to_mandal_without_pin(
    p_mandal_id, p_email, p_role, p_token_hash, p_expires_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_invitation(p_invitation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_mandal_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT i.mandal_id
    INTO v_mandal_id
  FROM public.mandal_invitations AS i
  WHERE i.id = p_invitation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found.';
  END IF;

  PERFORM public.consume_recent_user_pin(v_mandal_id, auth.uid());
  RETURN public.revoke_invitation_without_pin(p_invitation_id);
END;
$function$;

ALTER FUNCTION public.upsert_mandal_settings(
  uuid, text, text, text, text, text, text, boolean, boolean
) OWNER TO postgres;
ALTER FUNCTION public.invite_member_to_mandal(
  uuid, citext, text, text, timestamptz
) OWNER TO postgres;
ALTER FUNCTION public.revoke_invitation(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.upsert_mandal_settings(
  uuid, text, text, text, text, text, text, boolean, boolean
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.invite_member_to_mandal(
  uuid, citext, text, text, timestamptz
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_invitation(uuid)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.upsert_mandal_settings(
  uuid, text, text, text, text, text, text, boolean, boolean
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_member_to_mandal(
  uuid, citext, text, text, timestamptz
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_invitation(uuid)
  TO authenticated;

DO $pin_gated_rpc_contract$
BEGIN
  IF pg_get_functiondef(
    'public.upsert_mandal_settings(uuid,text,text,text,text,text,text,boolean,boolean)'::regprocedure
  ) NOT ILIKE '%consume_recent_user_pin%'
  OR pg_get_functiondef(
    'public.invite_member_to_mandal(uuid,citext,text,text,timestamptz)'::regprocedure
  ) NOT ILIKE '%consume_recent_user_pin%'
  OR pg_get_functiondef(
    'public.revoke_invitation(uuid)'::regprocedure
  ) NOT ILIKE '%consume_recent_user_pin%' THEN
    RAISE EXCEPTION 'Every PIN-gated settings/invitation RPC must consume one-time proof';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'public.upsert_mandal_settings_without_pin(uuid,text,text,text,text,text,text,boolean,boolean)'::regprocedure,
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.invite_member_to_mandal_without_pin(uuid,citext,text,text,timestamptz)'::regprocedure,
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.revoke_invitation_without_pin(uuid)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Authenticated callers must not execute private PIN-bypass implementations';
  END IF;
END;
$pin_gated_rpc_contract$;

NOTIFY pgrst, 'reload schema';
COMMIT;
