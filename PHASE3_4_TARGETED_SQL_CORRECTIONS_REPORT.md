# Phase 3.4 — Final Targeted SQL Corrections Report

**Project**: Shri Sundarkand Mandal Management App (`cmccivil4-sys/shri-sundarkand-mandal-management`)  
**Scope**: Targeted static SQL review and hardening of Phase 3.3 `06_phase3_1_rpc_rls_and_security_corrections.sql` and `07_phase3_2_workflow_and_integrity_fixes.sql` (plus inspection of `01`, `02`, `05` for `mandal_invitations.token_hash` uniqueness)  
**Safety Confirmation**:
- **No SQL was executed** and **no live Supabase or PostgreSQL instance was contacted**.
- Migrations **`01`–`06` and all prior backups remain untouched** relative to the Phase 3.4 pre-edit snapshot (`backups/pre_phase3_4_sql_20261210_095328/`).
- **No frontend source files, `.env*` files, `localStorage`, or IndexedDB records were modified**.

---

## 1. Changed Files
1. `supabase/migrations/07_phase3_2_workflow_and_integrity_fixes.sql` (updated to `1,472` lines)
2. `PHASE3_4_TARGETED_SQL_CORRECTIONS_REPORT.md` (newly created report)

*(No changes were required in `06_phase3_1_rpc_rls_and_security_corrections.sql`; verified clean in static inspection.)*

---

## 2. Targeted Corrections Implemented in Migration `07`

### 1. Actor Attribution Trigger (`enforce_scoped_actor_attribution()`, `07` lines `1132–1236`)
- **Defect Identified**: `enforce_scoped_actor_attribution()` was declared `SECURITY DEFINER`, which caused `current_user` inside the trigger body to always resolve to the function owner (e.g. `postgres`) rather than the invoking role. Consequently, `IF current_user IN ('anon', 'authenticated')` never matched missing-`sub` PostgREST requests (`auth.uid() IS NULL`), allowing them to fall through to the trusted service-role/DBA path.
- **Fix**:
  - Converted `enforce_scoped_actor_attribution()` to **`SECURITY INVOKER SET search_path = ''`**. Under `SECURITY INVOKER`, the trigger requires zero direct table privileges (it inspects only `NEW`, `OLD`, `TG_OP`, `TG_TABLE_NAME`, `auth.uid()`, `now()`, `current_user`, and `request.jwt.*` settings), and `current_user` accurately reflects the invoking PostgreSQL role.
  - Added defense-in-depth JWT claim inspection (`request.jwt.claim.role` and `request.jwt.claims::jsonb ->> 'role'`), failing closed on malformed `request.jwt.claims` or any non-`service_role` JWT role when `auth.uid() IS NULL` — blocking missing-`sub` PostgREST requests even if routed through a `SECURITY DEFINER` wrapper.
  - **Execution-Context Matrix**:
    1. **Authenticated user (`auth.uid() IS NOT NULL`)** — direct `authenticated` DML or authenticated `SECURITY DEFINER` RPC: `INSERT` forces `created_by := auth.uid()`, `updated_by := auth.uid()`, `updated_at := now()`; `UPDATE` blocks `mandal_id` changes and **any** `created_by` alteration (`NEW.created_by IS DISTINCT FROM OLD.created_by`, including `NULL -> non-NULL`), and refreshes `updated_by := auth.uid()` and `updated_at := now()`.
    2. **Unauthenticated / missing-`sub` client (`auth.uid() IS NULL` with `current_user IN ('anon', 'authenticated', 'authenticator')` OR JWT role `<> 'service_role'`)**: Rejected unconditionally on `INSERT` and `UPDATE`.
    3. **Trusted `service_role` / DBA (`auth.uid() IS NULL`, privileged `current_user`, and either JWT role `= 'service_role'` or no PostgREST JWT context)**: `INSERT` honors trusted `created_by` (including `NULL` for system-seeded rows) and defaults `updated_by := COALESCE(NEW.updated_by, NEW.created_by)`; `UPDATE` still enforces `mandal_id` immutability and preserves existing non-NULL `OLD.created_by`, while allowing controlled `NULL -> non-NULL` backfill of `created_by`.

### 2. Approval Status Constraint Verification (`public.admin_approvals`, `07` lines `985–1128`)
- **Defect Identified**: Naive substring/token checks (`v_condef !~* 'PENDING'`, etc.) could accept logically inverted or over-permissive constraints (e.g., `NOT IN (...)` or extra status values).
- **Fix**:
  - Replaced token-presence checks with **strict semantic verification** before touching any constraint:
    1. Confirms `public.admin_approvals.status` is `NOT NULL` (`attnotnull = true`), and confirms `admin_approvals_action_type_check` and `chk_diff_approver` both exist and are validated (`convalidated = true`).
    2. Matches strictly the single-column (`array_length(conkey, 1) = 1`) `CHECK` constraint bound to `status`, failing closed if count `<> 1` or `convalidated IS DISTINCT FROM true`.
    3. Extracts the `CHECK (...)` expression, validates its token skeleton against a strict syntactic allowlist (rejecting comments, `;`, `NOT`, `IS`, `NULL`, `LIKE`, `AND`, subqueries, etc.), verifies exact quoted-literal set equality (`ARRAY['APPROVED', 'PENDING', 'REJECTED']` pre-`07` or `ARRAY['APPROVED', 'PENDING', 'REJECTED', 'WITHDRAWN']` when `chk_admin_approvals_status` already exists), and runs a deterministic 7-value behavioral truth-table probe (`PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `'INVALID_STATUS_PROBE'`, `''`, `'pending'`).
    4. Only drops the single matched constraint when replacing with `chk_admin_approvals_status`, then post-checks that `admin_approvals_action_type_check` and `chk_diff_approver` remain intact.

### 3. Invitation Token Uniqueness (`public.mandal_invitations.token_hash`, `07` lines `877–981`)
- **Inspection Result (`01`, `02`, `05`)**: Confirmed `01_initial_schema.sql` (`line 83`), `02_security_hardening.sql`, and `05_phase3_1_preflight_and_ledger_alignment.sql` define no `UNIQUE` constraint or unique index on `mandal_invitations.token_hash`.
- **Fix**:
  - Added a safe preflight and enforcement block in `07` **without modifying or deleting any historical invitation records**:
    1. Checks `pg_constraint` / `pg_index` to fail closed if `uq_mandal_invitations_token_hash` already exists with a mismatched table, non-unique flag, partial predicate, or column list.
    2. Skips creation cleanly if a valid full unique constraint/index on `(token_hash)` already exists (rerun-safe).
    3. Otherwise scans all rows in `public.mandal_invitations` for duplicate `token_hash` groups; if duplicates exist, raises a descriptive preflight exception (reporting group count and up to 5 masked hash prefixes) rather than altering history.
    4. Adds `ALTER TABLE public.mandal_invitations ADD CONSTRAINT uq_mandal_invitations_token_hash UNIQUE (token_hash);` to eliminate `accept_invitation()` `TOO_MANY_ROWS` ambiguity and concurrent `token_hash` race conditions.

---

## 3. Comprehensive Static Verification Results

1. **`SECURITY DEFINER` / `SECURITY INVOKER` & `search_path`**:
   - Verified all `31` active non-trigger RPCs (`06` + `07`) and `4` non-attribution trigger functions (`prevent_audit_log_mutation`, `enforce_created_by`, `protect_transaction_immutable_fields`, `protect_scoped_ownership_immutable`) declare `SECURITY DEFINER SET search_path = ''`.
   - Verified `enforce_scoped_actor_attribution()` declares `SECURITY INVOKER SET search_path = ''`.
2. **All `31` Non-Trigger RPC `EXECUTE` Privileges**:
   - Verified `07` explicitly applies `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon;` and `GRANT EXECUTE ON FUNCTION ... TO authenticated;` to all `31` active non-trigger RPCs (`0` bare `FROM PUBLIC;` statements in `06` or `07`), while leaving all `5` trigger function permissions untouched.
3. **Function Signatures & Trigger Attachments**:
   - Confirmed `36` total active functions (`31` RPCs + `5` trigger functions) with `0` stale overload collisions across `01 → 02 → 05 → 06 → 07`.
   - Confirmed trigger attachments: `trg_admin_audit_log_immutable` (`05`), `trg_transactions_enforce_created_by` (`06`), `trg_transactions_protect_immutable` (`06`), `trg_programs_actor_attribution` (`07`, dropping `trg_programs_protect_ownership`), and `trg_directory_members_actor_attribution` (`07`, dropping `trg_directory_members_protect_ownership`).
4. **Static SQL & Frontend Build Checks**:
   - Static SQL structural audit passed: outer `BEGIN;`/`COMMIT;`, even `$$` counts, balanced parentheses (`bal = 0, min = 0`), zero `DROP TABLE` or `TRUNCATE` statements, and `01`–`06` byte-identical to `backups/pre_phase3_4_sql_20261210_095328/`.
   - `npx tsc --noEmit` exited `0` and `compile_applet` (`npm run build`) succeeded (frontend build only; does not test PostgreSQL execution).

---

## 4. Remaining Runtime Tests Requiring PostgreSQL / Supabase Staging

### Follow-up Local PostgreSQL Validation (2026-12-13)

- Added `.github/workflows/test-database-migrations.yml` and `scripts/test-migrations.sh` so migration SQL is exercised on PostgreSQL 15 for pull requests and pushes that change migrations.
- The test runs the clean-install chain `01 → 02 → 05 → 06 → 07`, re-runs `05 → 06 → 07`, and runs the legacy-upgrade chain `01 → 02 → 03 → 04 → 05 → 06 → 07` against isolated databases.
- The clean-install, rerun, and legacy-upgrade sequences passed locally against PostgreSQL 15 with minimal `auth` and `realtime` compatibility fixtures. The test also asserts the migration-07 invitation uniqueness constraint, actor-attribution trigger, and invitation RPC grants.
- This verifies migration execution and selected catalog state, but it does not emulate Supabase Auth/PostgREST or replace the staging behavior tests below.

1. **Supabase Staging Migration & Data Validation**: Run the migration chains against a disposable Supabase staging project with a pre-migration snapshot. The local PostgreSQL test does not include Supabase-managed Auth, PostgREST, or real Realtime behavior.
2. **Actor Attribution Context Tests (`enforce_scoped_actor_attribution()`)**:
   - Authenticated `INSERT`/`UPDATE` on `programs` and `mandal_directory_members`: confirm `created_by`/`updated_by` derivation, rejection of `created_by` updates (both non-NULL and `NULL -> non-NULL`), and `mandal_id` immutability.
   - Missing-`sub` `anon` and `authenticated` PostgREST / `SET LOCAL ROLE` attempts (`auth.uid() IS NULL`): confirm rejection directly AND when called through a `SECURITY DEFINER` helper with `request.jwt.claims` role `'authenticated'`/`'anon'`.
   - `service_role` and `postgres` DBA maintenance: confirm `INSERT` (including `NULL` `created_by`) and `NULL -> non-NULL` `created_by` backfill succeed while non-NULL `OLD.created_by` remains immutable.
3. **`admin_approvals` Semantic Constraint Check**: Verify `07` replaces `admin_approvals_status_check` with `chk_admin_approvals_status`, preserves `admin_approvals_action_type_check` and `chk_diff_approver`, passes idempotently on rerun, and fails closed if an unexpected `status` CHECK constraint is seeded in staging.
4. **Invitation `token_hash` Uniqueness**: Verify preflight rejects seeded duplicate `token_hash` rows without modifying history, creates `uq_mandal_invitations_token_hash` when clean, and enforces uniqueness under concurrent `invite_member_to_mandal()` calls.
5. **RPC Permission Matrix & Ledger Workflows**: Query `has_function_privilege('anon', ...)` (`false`) and `'authenticated'` (`true`) across all `31` RPCs, and exercise M1 remediation/classification, M2 pending-expense edit/review separation, L4 withdrawal, and canonical Realtime topic policies.

**Final Status**: `LOCAL POSTGRESQL MIGRATION CHECKS PASS — SUPABASE STAGING FUNCTIONAL VALIDATION STILL REQUIRED`
