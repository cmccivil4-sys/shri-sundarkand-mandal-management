# Phase 4A — Minimum Staging Setup Guide

Use an isolated, non-production Supabase project. Do **not** run staging tests against production, and do **not** commit or share passwords, `service_role` keys, or access tokens.

## 1. Minimum Staging Provisioning
1. Create a dedicated Supabase project (e.g., `shri-sundarkand-mandal-staging`) separate from any production project.
2. Confirm **Auth → Providers → Email** is enabled with **Confirm email** turned ON (`bootstrap_mandal()` and `accept_invitation()` require `email_confirmed_at IS NOT NULL`).
3. Confirm required PostgreSQL features:
   - **Extensions:** `citext` (enabled in Dashboard → Database → Extensions, or via `CREATE EXTENSION IF NOT EXISTS citext;` by the migration role) and `pgcrypto` / `gen_random_uuid()`.
   - **Schemas:** `public`, `auth` (`auth.users`, `auth.uid()`, `auth.jwt()`), and optionally `realtime` (`realtime.messages`, `realtime.topic()`).
   - **Roles:** Standard Supabase roles (`postgres` / `supabase_admin` for migrations; `authenticator`, `anon`, `authenticated`, `service_role` at runtime).
4. Migration execution role permissions must allow: `CREATE EXTENSION`, DDL on `public.*`, `SECURITY DEFINER` function ownership, `REVOKE`/`GRANT` on `public.*`, and (if Realtime is enabled) `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY` + `CREATE POLICY` on `realtime.messages`.

## 2. Secure Environment Configuration
- `.gitignore` excludes `.env*` (except `.env.example`), `backups/`, and `*.dump`/`*.backup`.
- Create a gitignored `.env.local` from `.env.example` containing **only** staging public client values:
  - `VITE_SUPABASE_URL` (staging `https://<project-ref>.supabase.co`)
  - `VITE_SUPABASE_PUBLISHABLE_KEY` (staging publishable/anon key)
- Never store `service_role` keys, PATs, or database passwords in `VITE_*` variables, source files, or chat messages. Supply `SUPABASE_STAGING_PROJECT_REF` and DB sessions only via secure local CLI/environment or Supabase Dashboard SQL Editor.

## 3. Pre-Migration Backup & Restore Verification
Before executing any migration SQL in staging:
1. **Capture Backup:**
   - **Supabase Dashboard:** Database → Backups → take a manual snapshot (or confirm PITR/daily backup timestamp).
   - **CLI (`pg_dump`):** `pg_dump --format=custom --no-owner --no-privileges --file=staging_pre_phase4.dump "$STAGING_DB_URL"` (into a gitignored directory).
2. **Verify Backup Integrity (Before Migrating):**
   - **Dashboard:** Confirm snapshot status is completed/available.
   - **CLI:** Run `pg_restore --list staging_pre_phase4.dump | head -n 30` and verify non-zero TOC entries.
3. **Verify Restore Path:**
   - Confirm staging can restore either via Supabase Dashboard Restore/Branching or `pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$SCRATCH_STAGING_DB_URL" staging_pre_phase4.dump`.

## 4. Authorized Migration Order (Wait for Approval Before Running)
- **Clean staging install:** `01_initial_schema.sql` → `02_security_hardening.sql` → `05_phase3_1_preflight_and_ledger_alignment.sql` → `06_phase3_1_rpc_rls_and_security_corrections.sql` → `07_phase3_2_workflow_and_integrity_fixes.sql` (do **not** run historical `03` or `04`).
- **Existing staging with `03`/`04`:** run `05` → `06` → `07`.
- After running, execute the staging test matrix in Section 5 of `PHASE3_5_FINAL_MIGRATION_COMPATIBILITY_REPORT.md`.
