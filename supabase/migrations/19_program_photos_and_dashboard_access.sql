-- 19_program_photos_and_dashboard_access.sql
-- Event photos are publicly readable, while uploads/deletes are restricted to
-- active Admin and Co-Admin accounts. Dashboard returns aggregate finance only.

BEGIN;

ALTER TABLE public.programs
  ADD COLUMN IF NOT EXISTS image_url text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'program-event-photos',
  'program-event-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS programs_insert ON public.programs;
CREATE POLICY programs_insert ON public.programs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_current_user_account_manager(mandal_id)
    AND (created_by IS NULL OR created_by = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS programs_update ON public.programs;
CREATE POLICY programs_update ON public.programs
  FOR UPDATE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id))
  WITH CHECK (
    public.is_current_user_account_manager(mandal_id)
    AND (updated_by IS NULL OR updated_by = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS programs_delete ON public.programs;
CREATE POLICY programs_delete ON public.programs
  FOR DELETE TO authenticated
  USING (
    public.is_current_user_account_manager(mandal_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.transactions t
      WHERE t.mandal_id = programs.mandal_id
        AND t.program_id = programs.id
    )
  );

DROP POLICY IF EXISTS program_event_photos_upload ON storage.objects;
CREATE POLICY program_event_photos_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'program-event-photos'
    AND CASE
      WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN public.is_current_user_account_manager(((storage.foldername(name))[1])::uuid)
      ELSE false
    END
  );

DROP POLICY IF EXISTS program_event_photos_delete ON storage.objects;
CREATE POLICY program_event_photos_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'program-event-photos'
    AND CASE
      WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN public.is_current_user_account_manager(((storage.foldername(name))[1])::uuid)
      ELSE false
    END
  );

CREATE OR REPLACE FUNCTION public.get_dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_mandal_id uuid;
  v_role text;
  v_currency text;
  v_mandal_name text;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT mm.mandal_id, mm.role
    INTO v_mandal_id, v_role
  FROM public.mandal_members mm
  WHERE mm.user_id = v_user_id AND mm.is_active = true
  ORDER BY CASE mm.role WHEN 'admin' THEN 1 WHEN 'sub_admin' THEN 2 ELSE 3 END
  LIMIT 1;

  IF v_mandal_id IS NULL THEN
    SELECT rar.mandal_id, 'user'
      INTO v_mandal_id, v_role
    FROM public.registration_approval_requests rar
    WHERE rar.user_id = v_user_id
      AND (
        rar.status = 'APPROVED'
        OR (rar.status = 'WITHDRAWN' AND rar.rejection_reason = 'Account designation changed to user')
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.mandal_members mm
        WHERE mm.user_id = v_user_id
      )
    ORDER BY rar.reviewed_at DESC NULLS LAST, rar.requested_at DESC
    LIMIT 1;
  END IF;

  IF v_mandal_id IS NULL THEN
    RAISE EXCEPTION 'Dashboard access is not approved for this account.';
  END IF;

  SELECT COALESCE(ms.currency_symbol, '₹'), COALESCE(ms.mandal_name, 'श्री सुंदरकांड मंडळ')
    INTO v_currency, v_mandal_name
  FROM public.mandal_settings ms
  WHERE ms.mandal_id = v_mandal_id;

  SELECT jsonb_build_object(
    'mandalId', v_mandal_id,
    'role', v_role,
    'mandalName', COALESCE(v_mandal_name, 'श्री सुंदरकांड मंडळ'),
    'currencySymbol', COALESCE(v_currency, '₹'),
    'month', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (WHERE t.tx_type = 'INCOME' AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false) AND t.date >= date_trunc('month', CURRENT_DATE)::date), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (WHERE t.tx_type = 'EXPENSE' AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false) AND t.date >= date_trunc('month', CURRENT_DATE)::date), 0)
    ),
    'lifetime', jsonb_build_object(
      'income', COALESCE(SUM(t.amount) FILTER (WHERE t.tx_type = 'INCOME' AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)), 0),
      'expense', COALESCE(SUM(t.amount) FILTER (WHERE t.tx_type = 'EXPENSE' AND t.approval_status = 'APPROVED' AND NOT COALESCE(t.cancelled, false)), 0)
    )
  )
  INTO v_result
  FROM public.transactions t
  WHERE t.mandal_id = v_mandal_id;

  RETURN v_result || jsonb_build_object(
    'upcomingEvents',
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'date', p.date,
        'description', p.description,
        'imageUrl', p.image_url,
        'status', p.status
      ) ORDER BY p.date ASC)
      FROM public.programs p
      WHERE p.mandal_id = v_mandal_id
        AND p.date >= CURRENT_DATE
        AND p.status IN ('PLANNED', 'ONGOING')
    ), '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_dashboard_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_overview() TO authenticated;

COMMIT;
