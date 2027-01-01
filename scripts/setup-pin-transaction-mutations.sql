-- Isolated PostgreSQL contract test for server-side PIN enforcement on
-- transaction create/edit RPCs. This fixture never connects to Supabase.
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE public.mandals (
  id uuid PRIMARY KEY,
  name text
);

CREATE TABLE public.mandal_settings (
  mandal_id uuid PRIMARY KEY,
  mandal_name text NOT NULL,
  registration_number text,
  address text,
  currency_symbol text,
  default_payment_mode text,
  default_scope text,
  show_cancelled_in_reports boolean,
  include_payment_breakdown_in_export boolean,
  updated_by uuid,
  updated_at timestamptz
);

CREATE TABLE public.mandal_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL,
  email citext NOT NULL,
  role text NOT NULL,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  invited_by uuid,
  used boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  revoked_by uuid
);

CREATE OR REPLACE FUNCTION public.is_current_admin(p_mandal_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
AS $function$ SELECT COALESCE(current_setting('test.is_admin', true), 'false') = 'true' $function$;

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
DECLARE v_row public.mandal_settings;
BEGIN
  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'only active administrators may update Mandal settings';
  END IF;
  INSERT INTO public.mandal_settings(
    mandal_id,mandal_name,registration_number,address,currency_symbol,
    default_payment_mode,default_scope,show_cancelled_in_reports,
    include_payment_breakdown_in_export,updated_by,updated_at
  ) VALUES (
    p_mandal_id,p_mandal_name,p_registration_number,p_address,p_currency_symbol,
    p_default_payment_mode,p_default_scope,p_show_cancelled_in_reports,
    p_include_payment_breakdown_in_export,auth.uid(),now()
  )
  ON CONFLICT (mandal_id) DO UPDATE SET
    mandal_name=EXCLUDED.mandal_name,updated_by=auth.uid(),updated_at=now()
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$function$;

CREATE OR REPLACE FUNCTION public.invite_member_to_mandal(
  p_mandal_id uuid,p_email citext,p_role text,p_token_hash text,p_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF NOT public.is_current_admin(p_mandal_id) THEN
    RAISE EXCEPTION 'only administrators may invite new members';
  END IF;
  INSERT INTO public.mandal_invitations(mandal_id,email,role,token_hash,expires_at,invited_by)
  VALUES(p_mandal_id,p_email,p_role,p_token_hash,p_expires_at,auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_invitation(p_invitation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_inv public.mandal_invitations%ROWTYPE;
BEGIN
  SELECT * INTO v_inv FROM public.mandal_invitations WHERE id=p_invitation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation not found.'; END IF;
  IF NOT public.is_current_admin(v_inv.mandal_id) THEN
    RAISE EXCEPTION 'only administrators may revoke invitations';
  END IF;
  UPDATE public.mandal_invitations SET revoked_at=now(),revoked_by=auth.uid()
  WHERE id=v_inv.id;
  RETURN true;
END;
$function$;

CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL,
  tx_type text NOT NULL
);

CREATE TABLE public.programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL,
  title text NOT NULL
);
GRANT SELECT, INSERT, UPDATE ON public.programs TO authenticated, service_role;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '') $$;

CREATE OR REPLACE FUNCTION public.is_current_user_account_manager(p_mandal_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT COALESCE(current_setting('test.is_manager', true), 'false') = 'true' $$;

CREATE TABLE public.test_pin_proofs (
  mandal_id uuid NOT NULL,
  user_id uuid NOT NULL,
  PRIMARY KEY (mandal_id, user_id)
);

CREATE OR REPLACE FUNCTION public.consume_recent_user_pin(p_mandal_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id
     OR NOT public.is_current_user_account_manager(p_mandal_id) THEN
    RAISE EXCEPTION 'PIN proof actor or role mismatch';
  END IF;
  DELETE FROM public.test_pin_proofs
  WHERE mandal_id = p_mandal_id AND user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'fresh one-time PIN proof required';
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.test_seed_pin_proof(p_mandal_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  INSERT INTO public.test_pin_proofs(mandal_id,user_id)
  VALUES (p_mandal_id,p_user_id)
  ON CONFLICT (mandal_id,user_id) DO UPDATE SET user_id = EXCLUDED.user_id
$function$;
GRANT EXECUTE ON FUNCTION public.test_seed_pin_proof(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.test_clear_pin_proofs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  DELETE FROM public.test_pin_proofs;
END;
$function$;
GRANT EXECUTE ON FUNCTION public.test_clear_pin_proofs() TO authenticated;



-- Minimal stand-ins for the live implementations. The migration renames these
-- functions and wraps them; business validation remains delegated to them.
CREATE OR REPLACE FUNCTION public.create_mandal_transaction(
  p_mandal_id uuid,
  p_tx_type text,
  p_date date,
  p_category text,
  p_description text,
  p_amount numeric,
  p_payment_mode text,
  p_scope text,
  p_program_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_payer text DEFAULT NULL,
  p_reference_number text DEFAULT NULL,
  p_receipt_required boolean DEFAULT false,
  p_vendor text DEFAULT NULL,
  p_voucher_number text DEFAULT NULL,
  p_document_ref text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_tx public.transactions;
BEGIN
  INSERT INTO public.transactions(mandal_id,tx_type)
  VALUES (p_mandal_id,p_tx_type)
  RETURNING * INTO v_tx;
  RETURN v_tx;
END;
$function$;

CREATE OR REPLACE FUNCTION public.edit_mandal_transaction(
  p_transaction_id uuid,
  p_date date,
  p_category text,
  p_description text,
  p_amount numeric,
  p_payment_mode text,
  p_scope text,
  p_program_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_payer text DEFAULT NULL,
  p_reference_number text DEFAULT NULL,
  p_vendor text DEFAULT NULL,
  p_voucher_number text DEFAULT NULL,
  p_document_ref text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_tx public.transactions;
BEGIN
  SELECT * INTO v_tx FROM public.transactions WHERE id = p_transaction_id;
  RETURN v_tx;
END;
$function$;

