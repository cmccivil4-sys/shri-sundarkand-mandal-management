-- Preserve append-only audit history when an auth user is deleted.
--
-- These two columns are historical UUID snapshots, not live ownership links.
-- Keeping ON DELETE SET NULL would UPDATE audit rows during auth.users deletion,
-- which correctly fails because admin_audit_log is protected by an immutable
-- UPDATE/DELETE trigger.
--
-- Keep actor_user_id / target_user_id values and email snapshots intact.
-- Do not modify the append-only trigger or existing audit rows.

ALTER TABLE public.admin_audit_log
  DROP CONSTRAINT IF EXISTS admin_audit_log_actor_user_id_fkey;

ALTER TABLE public.admin_audit_log
  DROP CONSTRAINT IF EXISTS admin_audit_log_target_user_id_fkey;

-- Intentionally retain:
--   * trg_admin_audit_log_immutable
--   * admin_audit_log_mandal_id_fkey
--   * all existing audit records and their historical UUID/email values
