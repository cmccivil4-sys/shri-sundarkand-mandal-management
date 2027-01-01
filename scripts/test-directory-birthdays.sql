CREATE TABLE public.mandal_directory_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL,
  name text NOT NULL,
  designation text NOT NULL
);
ALTER TABLE public.mandal_directory_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.mandal_directory_members TO authenticated;

CREATE OR REPLACE FUNCTION public.is_current_user_account_manager(p_mandal_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
AS $function$
  SELECT COALESCE(current_setting('test.is_manager', true), 'false') = 'true'
$function$;

CREATE POLICY mandal_directory_members_select
  ON public.mandal_directory_members FOR SELECT TO authenticated
  USING (public.is_current_user_account_manager(mandal_id));
CREATE POLICY mandal_directory_members_update
  ON public.mandal_directory_members FOR UPDATE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id))
  WITH CHECK (public.is_current_user_account_manager(mandal_id));

INSERT INTO public.mandal_directory_members(mandal_id,name,designation)
VALUES ('22222222-2222-4222-8222-222222222222','Birthday Test Member','सदस्य');

\ir ../supabase/migrations/20270101190000_add_directory_member_birth_date.sql

SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
SELECT set_config('test.is_manager','true',false);
SET ROLE authenticated;

DO $manager_can_view_birthdays$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.mandal_directory_members;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin/Co-Admin should see directory birth dates'; END IF;
END;
$manager_can_view_birthdays$;

UPDATE public.mandal_directory_members
SET date_of_birth='1990-02-28'
WHERE name='Birthday Test Member';

DO $manager_birth_date_persisted$
DECLARE v_date date;
BEGIN
  SELECT date_of_birth INTO v_date FROM public.mandal_directory_members
  WHERE name='Birthday Test Member';
  IF v_date IS DISTINCT FROM DATE '1990-02-28' THEN
    RAISE EXCEPTION 'Manager birth date update was not persisted';
  END IF;
END;
$manager_birth_date_persisted$;

SELECT set_config('test.is_manager','false',false);
DO $ordinary_member_cannot_view_birthdays$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.mandal_directory_members;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Member/User must not read directory birth dates'; END IF;
END;
$ordinary_member_cannot_view_birthdays$;

RESET ROLE;
SELECT 'Admin/Co-Admin-only birthday data RLS tests passed' AS result;
