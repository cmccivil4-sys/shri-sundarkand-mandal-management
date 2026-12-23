-- 17_registration_approval_notifications.sql
-- Separate verified signup approval queue. This does not create directory members.
BEGIN;
CREATE TABLE IF NOT EXISTS public.registration_approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_role text CHECK (assigned_role IS NULL OR assigned_role IN ('member','sub_admin','admin')),
  rejection_reason text
);
CREATE INDEX IF NOT EXISTS registration_approval_requests_mandal_status_idx
  ON public.registration_approval_requests(mandal_id, status, requested_at DESC);
ALTER TABLE public.registration_approval_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS registration_approval_requests_manager_read ON public.registration_approval_requests;
CREATE POLICY registration_approval_requests_manager_read
  ON public.registration_approval_requests FOR SELECT TO authenticated
  USING (public.is_current_user_account_manager(mandal_id));
REVOKE ALL ON public.registration_approval_requests FROM anon, authenticated;
GRANT SELECT ON public.registration_approval_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.registration_approval_requests TO service_role;
COMMIT;