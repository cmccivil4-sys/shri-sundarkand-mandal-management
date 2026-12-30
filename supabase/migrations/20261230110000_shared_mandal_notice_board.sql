-- Shared mandal notice board. Kept separate from any per-user notification inbox
-- table that may already exist in an environment.
BEGIN;

CREATE TABLE IF NOT EXISTS public.mandal_notice_board (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id uuid NOT NULL REFERENCES public.mandals(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  category text NOT NULL DEFAULT 'GENERAL',
  pinned boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_name text,
  created_by_role text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mandal_notice_board_title_length_check
    CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  CONSTRAINT mandal_notice_board_message_length_check
    CHECK (char_length(btrim(message)) BETWEEN 2 AND 2000),
  CONSTRAINT mandal_notice_board_category_check
    CHECK (category IN ('GENERAL', 'PROGRAM', 'URGENT', 'PATH')),
  CONSTRAINT mandal_notice_board_created_by_role_check
    CHECK (created_by_role IS NULL OR created_by_role IN ('admin', 'sub_admin'))
);

CREATE INDEX IF NOT EXISTS mandal_notice_board_mandal_created_idx
  ON public.mandal_notice_board (mandal_id, created_at DESC);

CREATE INDEX IF NOT EXISTS mandal_notice_board_mandal_pinned_idx
  ON public.mandal_notice_board (mandal_id, pinned DESC, created_at DESC);

ALTER TABLE public.mandal_notice_board ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandal_notice_board FROM anon;
REVOKE ALL ON public.mandal_notice_board FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mandal_notice_board TO authenticated;

DROP POLICY IF EXISTS mandal_notice_board_read_approved ON public.mandal_notice_board;
CREATE POLICY mandal_notice_board_read_approved
  ON public.mandal_notice_board
  FOR SELECT TO authenticated
  USING (
    public.is_current_user_program_reader(mandal_id)
    OR public.is_current_user_account_manager(mandal_id)
  );

DROP POLICY IF EXISTS mandal_notice_board_manager_insert ON public.mandal_notice_board;
CREATE POLICY mandal_notice_board_manager_insert
  ON public.mandal_notice_board
  FOR INSERT TO authenticated
  WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS mandal_notice_board_manager_update ON public.mandal_notice_board;
CREATE POLICY mandal_notice_board_manager_update
  ON public.mandal_notice_board
  FOR UPDATE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id))
  WITH CHECK (public.is_current_user_account_manager(mandal_id));

DROP POLICY IF EXISTS mandal_notice_board_manager_delete ON public.mandal_notice_board;
CREATE POLICY mandal_notice_board_manager_delete
  ON public.mandal_notice_board
  FOR DELETE TO authenticated
  USING (public.is_current_user_account_manager(mandal_id));

COMMIT;
