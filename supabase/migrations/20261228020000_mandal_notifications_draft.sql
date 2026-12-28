-- DRAFT MIGRATION (DO NOT EXECUTE AUTOMATICALLY)
-- Purpose: Add mandal_notifications table for Dashboard & Notifications page announcements.
-- Security: Admin and Co-Admin (sub_admin) can create, update, pin, and delete notifications.
--           Members and approved Users have read-only (SELECT) access.

BEGIN;

CREATE TABLE IF NOT EXISTS public.mandal_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 120),
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 2 AND 2000),
  category text NOT NULL DEFAULT 'GENERAL'
    CHECK (category IN ('GENERAL', 'PROGRAM', 'PATH', 'URGENT')),
  pinned boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_name text,
  created_by_role text CHECK (created_by_role IN ('admin', 'sub_admin')),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mandal_notifications_mandal_created
  ON public.mandal_notifications (mandal_id, pinned DESC, created_at DESC);

ALTER TABLE public.mandal_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mandal_notifications_select_approved" ON public.mandal_notifications;
CREATE POLICY "mandal_notifications_select_approved"
  ON public.mandal_notifications
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.mandal_members mm
      WHERE mm.mandal_id = mandal_notifications.mandal_id
        AND mm.user_id = (SELECT auth.uid())
        AND mm.is_active = true
    )
    OR EXISTS (
      SELECT 1
      FROM public.registration_approval_requests rar
      WHERE rar.mandal_id = mandal_notifications.mandal_id
        AND rar.user_id = (SELECT auth.uid())
        AND rar.status = 'APPROVED'
    )
  );

DROP POLICY IF EXISTS "mandal_notifications_insert_managers" ON public.mandal_notifications;
CREATE POLICY "mandal_notifications_insert_managers"
  ON public.mandal_notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.mandal_members mm
      WHERE mm.mandal_id = mandal_notifications.mandal_id
        AND mm.user_id = (SELECT auth.uid())
        AND mm.is_active = true
        AND mm.role IN ('admin', 'sub_admin')
    )
  );

DROP POLICY IF EXISTS "mandal_notifications_update_managers" ON public.mandal_notifications;
CREATE POLICY "mandal_notifications_update_managers"
  ON public.mandal_notifications
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.mandal_members mm
      WHERE mm.mandal_id = mandal_notifications.mandal_id
        AND mm.user_id = (SELECT auth.uid())
        AND mm.is_active = true
        AND mm.role IN ('admin', 'sub_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.mandal_members mm
      WHERE mm.mandal_id = mandal_notifications.mandal_id
        AND mm.user_id = (SELECT auth.uid())
        AND mm.is_active = true
        AND mm.role IN ('admin', 'sub_admin')
    )
  );

DROP POLICY IF EXISTS "mandal_notifications_delete_managers" ON public.mandal_notifications;
CREATE POLICY "mandal_notifications_delete_managers"
  ON public.mandal_notifications
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.mandal_members mm
      WHERE mm.mandal_id = mandal_notifications.mandal_id
        AND mm.user_id = (SELECT auth.uid())
        AND mm.is_active = true
        AND mm.role IN ('admin', 'sub_admin')
    )
  );

COMMIT;
