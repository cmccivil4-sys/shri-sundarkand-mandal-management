-- Keep audit actor/target UUIDs as immutable historical identifiers.
-- FK ON DELETE SET NULL attempts UPDATE on this append-only table and blocks auth.users deletion.
BEGIN;
ALTER TABLE public.admin_audit_log
  DROP CONSTRAINT IF EXISTS admin_audit_log_actor_user_id_fkey;
ALTER TABLE public.admin_audit_log
  DROP CONSTRAINT IF EXISTS admin_audit_log_target_user_id_fkey;
COMMIT;
