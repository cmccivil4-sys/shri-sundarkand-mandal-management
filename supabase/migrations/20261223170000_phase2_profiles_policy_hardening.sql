BEGIN;

-- Restrict cross-user profile reads to active Admin and Co-Admin accounts.
-- Every authenticated user can still read and update their own profile.
ALTER POLICY profiles_select ON public.profiles
  USING (
    id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.mandal_members AS admin_member
      JOIN public.mandal_members AS target_member
        ON target_member.mandal_id = admin_member.mandal_id
      WHERE admin_member.user_id = (SELECT auth.uid())
        AND admin_member.is_active = true
        AND admin_member.role IN ('admin', 'sub_admin')
        AND target_member.user_id = profiles.id
        AND target_member.is_active = true
    )
  );

ALTER POLICY profiles_insert ON public.profiles
  WITH CHECK (id = (SELECT auth.uid()));

ALTER POLICY profiles_update ON public.profiles
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- Avoid per-row re-evaluation of the caller identity in directory attribution checks.
ALTER POLICY mandal_directory_members_insert ON public.mandal_directory_members
  WITH CHECK (
    public.is_current_user_account_manager(mandal_id)
    AND (created_by IS NULL OR created_by = (SELECT auth.uid()))
  );

ALTER POLICY mandal_directory_members_update ON public.mandal_directory_members
  USING (public.is_current_user_account_manager(mandal_id))
  WITH CHECK (
    public.is_current_user_account_manager(mandal_id)
    AND (updated_by IS NULL OR updated_by = (SELECT auth.uid()))
  );

DO $phase2_profiles_check$
DECLARE
  v_select_policy text;
  v_insert_policy text;
  v_update_policy text;
BEGIN
  SELECT qual INTO v_select_policy
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_select';

  SELECT with_check INTO v_insert_policy
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_insert';

  SELECT qual || ' ' || with_check INTO v_update_policy
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_update';

  IF v_select_policy IS NULL
     OR v_select_policy NOT ILIKE '%admin%'
     OR v_select_policy NOT ILIKE '%sub_admin%'
     OR v_select_policy NOT ILIKE '%auth.uid()%' THEN
    RAISE EXCEPTION 'Profile SELECT policy is not restricted to active Admin/Co-Admin and self access';
  END IF;

  IF v_insert_policy IS NULL OR v_insert_policy NOT ILIKE '%auth.uid()%' THEN
    RAISE EXCEPTION 'Profile INSERT self-only policy check is missing';
  END IF;

  IF v_update_policy IS NULL OR v_update_policy NOT ILIKE '%auth.uid()%' THEN
    RAISE EXCEPTION 'Profile UPDATE self-only policy check is missing';
  END IF;
END;
$phase2_profiles_check$;

COMMIT;
