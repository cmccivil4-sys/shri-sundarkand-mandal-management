-- Isolated PostgreSQL contract test for server-side PIN enforcement on
-- transaction create/edit RPCs. This fixture never connects to Supabase.
CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL
);

CREATE TABLE public.programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL,
  title text NOT NULL
);
GRANT INSERT, UPDATE ON public.programs TO authenticated, service_role;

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
  INSERT INTO public.transactions(mandal_id)
  VALUES (p_mandal_id)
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

