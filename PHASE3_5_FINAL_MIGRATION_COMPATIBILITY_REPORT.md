# Phase 3.5 — Final Migration 05 Compatibility & Cross-Migration Review Report

**Project:** Shri Sundarkand Mandal Management App (`cmccivil4-sys/shri-sundarkand-mandal-management`)  
**Scope:** Final static compatibility review of `supabase/migrations/05_phase3_1_preflight_and_ledger_alignment.sql` against `01_initial_schema.sql`, `02_security_hardening.sql`, `06_phase3_1_rpc_rls_and_security_corrections.sql`, and `07_phase3_2_workflow_and_integrity_fixes.sql` (with `03` and `04` preserved as historical/superseded reference).  
**Final Decision:** **`STATIC REVIEW PASS — READY FOR STAGING TESTS`**

---

## 1. Migration 05 Review & Final Corrections Applied

Before editing `05_phase3_1_preflight_and_ledger_alignment.sql`, a verified pre-edit backup was created at `backups/pre_phase3_5_final_sql_20261210_102736/` (including SHA-256 checksums of all 7 migration files and prior reports).

### 1.1 Findings Fixed in Migration 05
1. **Pre-DDL Base Schema Compatibility (`Section 2.0`)**: Added fail-fast catalog verification before preflight/DDL execution across all 10 pre-existing `01`/`02` tables (`mandals`, `profiles`, `mandal_members`, `programs`, `transactions`, `receipt_counters`, `mandal_invitations`, `monthly_archives`, `admin_audit_log`, `admin_approvals`), verifying required column existence, PostgreSQL types (`uuid`, `text`, `date`, `numeric`, `bool`, `timestamptz`, `int8`, `citext`, `jsonb`), `NOT NULL` flags, defaults (including `receipt_counters.next_counter` as `int8 NOT NULL DEFAULT 1`), and all 10 primary keys.
2. **Invitation `token_hash` Duplicate Preflight (`Section 2.3b`)**: Added a non-destructive preflight duplicate check on `public.mandal_invitations(token_hash)` (guarded to skip if a valid non-partial unique index on `(token_hash)` already exists) so duplicate historical token hashes fail clearly in Migration `05` without modifying or deleting any invitation records, aligning preflight directly with `07`'s `uq_mandal_invitations_token_hash`.
3. **Exact Duplicate Group Counts (`Sections 2.1, 2.2, 2.3`)**: Separated total duplicate-group counting from the `LIMIT 5` sample formatting so diagnostics report exact duplicate counts.
4. **Complete Post-DDL Catalog Verification (`Sections 10.1 & 10.2`)**: Expanded Section `10.1` and `10.2` to verify all base, altered, and new columns/types/nullability/defaults across all 12 tables, all 12 primary keys, all 4 required base/program/archive `UNIQUE` constraints (`mandal_members(mandal_id, user_id)`, `programs(mandal_id, id)`, `programs(mandal_id, name, date)`, `monthly_archives(mandal_id, month)`), semantic `CHECK` constraints, all 35 foreign keys (`10.3`), `idx_mandal_directory_members_mandal`, and RLS enabled on all 12 tables (`10.4`).

### 1.2 Migration 05 Verification Matrix (All 7 Required Areas)
- **Existing-table compatibility:** `mandal_settings`, `mandal_directory_members`, and all 10 base `01`/`02` tables are verified via `pg_attribute`/`pg_type`/`pg_constraint`/`pg_attrdef` rather than trusting `CREATE TABLE IF NOT EXISTS`.
- **Existing-column compatibility:** Verified pre-DDL (`2.0`) and post-DDL (`10.1`), including `transactions.created_by` nullable `uuid`, `mandal_invitations.email` `citext`, `mandal_invitations.token_hash` `text NOT NULL`, and all 35 FKs (`10.3`).
- **Constraints & indexes:** Pre-existing constraints (1–10) and indexes (1–6) with matching names are verified via strict catalog metadata (`convalidated`, `condeferrable`, `indisvalid`, `indisready`, `indexprs IS NULL`, `indnatts = indnkeyatts`), syntactic allowlists, and truth-table `EXECUTE` probes; `Section 7` drops only the exact non-deferrable, non-partial, zero-`INCLUDE` `UNIQUE (mandal_id, email)` constraint/index from `01` while excluding `uq_mandal_invitations_token_hash` and failing closed on unexpected variants.
- **Invitation `token_hash` uniqueness:** Checked in `2.3b` (failing preflight clearly on duplicates, never rewriting/deleting invitations) and excluded from `Section 7` drops; `07` creates `uq_mandal_invitations_token_hash`.
- **Receipt counter safety:** `Section 2.2` and `Section 6` use zero-trimmed digit string length + 19-digit lexicographic ceiling (`'9223372036854775806'`) so arbitrarily long `REC-<digits>` strings cannot overflow `::numeric`/`::bigint`, blank/whitespace `receipt_number` fails preflight, non-`REC-<digits>` historical formats are safely skipped from counter calculation without crashing, and `receipt_counters.next_counter` only advances monotonically (`GREATEST`).
- **Legacy transactions:** `NULL tx_type` is preserved (no automated guessing; `tx_type SET NOT NULL` runs only when zero `NULL` rows exist); invalid non-`NULL` `tx_type` fails preflight (`2.4`); cancelled rows with blank reasons and missing/cross-Mandal `program_id` rows raise preflight diagnostics and are protected by `NOT VALID` constraints (`chk_transactions_cancel_reason`, `fk_transactions_mandal_program`) pending admin remediation in `07`.
- **Migration execution:** Wrapped in `BEGIN; ... COMMIT;`, idempotent across `01 -> 02 -> 05` and `01 -> 02 -> 03 -> 04 -> 05`, zero `DROP TABLE`, `TRUNCATE`, or destructive historical updates.

---

## 2. Cross-Migration Review (`01` -> `02` -> `05` -> `06` -> `07`)

- **Function Signatures & Overloads:** Across all 5 active migrations, 36 active functions remain in `public` (31 non-trigger RPC/helper functions + 5 trigger functions). Legacy overloads (`create_mandal_transaction` 10-arg and `get_admin_invitations` 7-column from `02`) are explicitly dropped in `06`. Note: `protect_scoped_ownership_immutable()` from `06` remains defined as an unattached `RETURNS trigger` function after `07` replaces its triggers with `enforce_scoped_actor_attribution()`; because trigger functions cannot be invoked via RPC, it poses no runtime risk. **Zero stale/duplicate overloads remain.**
- **Security Context & `search_path`:** All 36 active functions declare `SET search_path = ''` and use schema-qualified `public.*` / `auth.*` / `realtime.*` references (`0` unqualified app table references). `35` functions use `SECURITY DEFINER`, and `enforce_scoped_actor_attribution()` uses `SECURITY INVOKER` so `current_user` reflects the caller's actual DB role while rejecting missing-`sub` PostgREST/JWT sessions (`anon`, `authenticated`, `authenticator`, or non-`service_role` JWT claims) and preserving `mandal_id` and `created_by` immutability.
- **Function `EXECUTE` Privileges:** All 31 non-trigger functions have `REVOKE EXECUTE ... FROM PUBLIC, anon` and `GRANT EXECUTE ... TO authenticated` across `06` and `07`. None of the 5 trigger functions are granted to `authenticated`.
- **Table Grants & RLS (All 12 Public Tables):** Every table enables RLS (`05` + `06`) and resets privileges (`REVOKE ALL PRIVILEGES ... FROM PUBLIC, anon, authenticated` in `06`):
  - Read-only to `authenticated` (client mutations via hardened RPCs only): `mandals`, `mandal_members`, `transactions`, `receipt_counters`, `monthly_archives`, `admin_audit_log`, `admin_approvals`, `mandal_settings`.
  - Direct table access completely blocked (`NONE`): `mandal_invitations` (`mandal_invitations_deny_all` policy + zero grants; admin listing via `get_admin_invitations()`).
  - Controlled direct client DML: `profiles` (`SELECT` self/same-Mandal active members, `INSERT`/`UPDATE` self), `programs` (`SELECT` active members; admin `INSERT`/`UPDATE`/`DELETE` gated by `enforce_scoped_actor_attribution()` and unreferenced check), `mandal_directory_members` (`SELECT` active members; admin `INSERT`/`UPDATE` gated by `enforce_scoped_actor_attribution()`; `DELETE` denied).
- **Workflow & Hardening Integrity:**
  - `admin_approvals` status `CHECK` upgrade in `07` semantically verifies the single-column `status` constraint (`PENDING`/`APPROVED`/`REJECTED` -> adds `WITHDRAWN`), preserves `admin_approvals_action_type_check` and `chk_diff_approver`, and restricts withdrawal to the original requesting admin.
  - Pending expenses cannot be edited via `edit_mandal_transaction()`, and `review_expense_transaction()` blocks self-review by either submitter (when `>= 2` admins) or prior modifier (`updated_by`).
  - `invite_member_to_mandal()` blocks inviting active Mandal members, locks the Mandal row, checks `token_hash` uniqueness (`uq_mandal_invitations_token_hash`), auto-revokes expired pending invites, and enforces `2–5` capacity.
  - `admin_audit_log` enforces append-only immutability via `trg_admin_audit_log_immutable` (`prevent_audit_log_mutation()`) + RLS `USING (false)` `UPDATE`/`DELETE` policies.
  - `realtime.messages` policies in `07` guard on `to_regprocedure('realtime.topic()') IS NOT NULL`, validate canonical UUIDs (`^mandal:([0-9A-Fa-f]{8}-...)$`), and check `is_current_member` / `is_current_admin`.

---

## 3. Static Validation vs. Runtime Verification Boundary

### 3.1 Static Checks Performed (Verified Locally, Zero DB Connection)
- **SQL Lexer & Structural Audit (`python3`):** Verified across `01`, `02`, `05`, `06`, `07` — balanced `$$` dollar quotes, `0` unbalanced parentheses/quotes, `BEGIN;`/`COMMIT;` wrappers in `02`/`05`/`06`/`07`, `0` non-comment `DROP TABLE` or `TRUNCATE` statements, `0` stale overloads, `0` missing `SET search_path = ''`, `0` missing RPC `REVOKE`/`GRANT` entries, and `100%` SHA-256 parity of `01`, `02`, `03`, `04`, `06`, `07` against pre-edit backups.
- **Frontend Build Checks:** `npx tsc --noEmit` (exit 0) and `npm run build` / `compile_applet` (succeeded). *(Note: Frontend compilation confirms the React app builds cleanly and is untouched; it does **not** validate SQL execution against PostgreSQL.)*

### 3.2 Runtime Verification Boundary (Not Yet Executed)
- **Not executed (per strict safety rules):** No live Supabase or PostgreSQL engine parsed, compiled, or executed Migrations `01 -> 02 -> 05 -> 06 -> 07`. Dynamic PL/pgSQL blocks (`DO $$ ... $$`), catalog views (`pg_constraint`/`pg_index`), `realtime.messages` policies, concurrent `FOR UPDATE` locking, and RLS enforcement under `anon`/`authenticated`/`service_role` JWT contexts **must** be verified in an isolated PostgreSQL/Supabase staging database.

---

## 4. Staging Execution Checklist

1. **Snapshot Staging:** Take a full logical/physical backup of the target staging database before running any SQL.
2. **Verify Checksums:** Confirm `supabase/migrations/01`, `02`, `05`, `06`, `07` match the SHA-256 hashes recorded in Section 6 (skip `03` and `04` on clean installs).
3. **Run Sequence:** Execute in strict order inside separate transactions/files: `01_initial_schema.sql` -> `02_security_hardening.sql` -> `05_phase3_1_preflight_and_ledger_alignment.sql` -> `06_phase3_1_rpc_rls_and_security_corrections.sql` -> `07_phase3_2_workflow_and_integrity_fixes.sql`.
4. **Inspect Notices:** Review `RAISE NOTICE` outputs from `05` (`2.4`) for legacy `NULL tx_type`, blank `cancel_reason`, or invalid `program_id` rows; remediate via `remediate_legacy_transaction()` and `classify_legacy_transaction()`, then optionally `VALIDATE CONSTRAINT` in a controlled maintenance window.
5. **Run Test Matrix (Section 5):** Execute all staging verification tests before any production promotion.

---

## 5. Comprehensive Staging Test Matrix

| Area | Scenario & Expected Outcome |
| :--- | :--- |
| **Clean Install** | Run `01 -> 02 -> 05 -> 06 -> 07` on an empty Supabase/PG database; verify `transactions.tx_type` is `NOT NULL` and all 12 tables, 36 functions, and policies exist cleanly. |
| **Legacy Upgrade** | Seed `01 -> 02` with legacy rows (`NULL tx_type`, `REC-0001..REC-0010`, valid programs/invitations); run `05 -> 06 -> 07`; confirm `NULL tx_type` rows remain `NULL`, `receipt_counters.next_counter = 11`, and preflight passes. |
| **Preflight Rollback** | Inject in isolated copies: (a) duplicate `programs(mandal_id, name, date)`, (b) duplicate `token_hash`, (c) `REC-9223372036854775807`, (d) mismatched column type (`next_counter` as `int4`), (e) unexpected `UNIQUE` index on `mandal_invitations(email, mandal_id)`; confirm `05` fails cleanly and rolls back all changes. |
| **Idempotency / Rerun** | Re-run `05 -> 06 -> 07` (and test `01 -> 02 -> 03 -> 04 -> 05 -> 06 -> 07`); confirm zero errors and identical catalog state. |
| **Function & Table Privileges** | As `anon`, verify all 31 RPCs and all 12 tables return permission denied; as `authenticated`, verify direct `INSERT`/`UPDATE`/`DELETE` on `transactions`, `mandals`, `mandal_members`, `mandal_invitations`, `admin_audit_log`, `admin_approvals`, `mandal_settings`, `monthly_archives` fail. |
| **RLS & Probing** | As authenticated member of Mandal A, verify `is_member(other_user, mandal_a)` and `is_admin(other_user, mandal_a)` return `false`; verify zero rows leak from Mandal B. |
| **Triggers (`enforce_scoped_actor_attribution`)** | On `programs`/`mandal_directory_members`: authenticated `INSERT` forces `created_by = auth.uid()`; authenticated `UPDATE` rejects any `created_by` change (including `NULL -> uuid`) and `mandal_id` change; simulated missing-`sub` PostgREST call (`request.jwt.claims` with `role='authenticated'` and no `sub`) inside a `SECURITY DEFINER` wrapper fails closed; `service_role` backfill of `NULL created_by` succeeds while non-`NULL` `created_by` remains immutable. |
| **Dual-Admin & Expense Workflow** | Test `request_admin_promotion` -> `withdraw_admin_approval` (requester only) -> `reject_admin_approval` / `approve_admin_promotion` (second admin only); verify `edit_mandal_transaction` blocks `PENDING` expenses and `review_expense_transaction` blocks submitter (when `>=2` admins) and `updated_by` modifier. |
| **Invitations & Concurrency** | Test duplicate active email rejection, active-member invite rejection, expired-invite auto-revocation on re-invite, capacity `2–5` enforcement under concurrent invites, and concurrent `generate_receipt_number()` uniqueness. |
| **Realtime & Audit Log** | Subscribe/publish on `mandal:<valid-uuid>` vs non-UUID topic (`mandal:not-a-uuid`) for member vs admin; verify `UPDATE`/`DELETE` on `admin_audit_log` fails even for privileged roles via `trg_admin_audit_log_immutable`. |

---

## 6. Backup Inventory, Changed Files & SHA-256 Digests

- **Pre-edit backup (this pass):** `backups/pre_phase3_5_final_sql_20261210_102736/`
- **Earlier Phase 3.5 backup (preserved):** `backups/pre_phase3_5_sql_20261210_095723/`
- **Modified in this pass:**
  - `supabase/migrations/05_phase3_1_preflight_and_ledger_alignment.sql` (1,982 lines; SHA-256: `736971db9f4f983c30d93784118fedb1490906112fe60ea736ae501795b2dea5`)
- **Created in this pass:**
  - `PHASE3_5_FINAL_MIGRATION_COMPATIBILITY_REPORT.md`
- **Unchanged migrations (verified byte-identical to pre-edit backups):**
  - `01_initial_schema.sql` — `cebca353edc211e3d0a067b46f678bedd38466f536c0dec48f2f1adf67fa3c08`
  - `02_security_hardening.sql` — `6090812ffb52f0334c2d56527b8d1bc8b71b583df45993b365617f2fb24d3188`
  - `03_phase3_ledger_and_member_alignment.sql` — `957b641ae90edc573cf1a79189417232033b35c3ad7c1dd796fbcb1cfe70315e`
  - `04_phase3_rpc_rls_and_bootstrap.sql` — `dc9ec78f76273208cff92592c11b682a5a5f7d665c97193790218a2a8ff4c589`
  - `06_phase3_1_rpc_rls_and_security_corrections.sql` — `f3f21ea4a4b38235b3444f95b4c4e0e447d35618045de9a5db608e3f39e6c61f`
  - `07_phase3_2_workflow_and_integrity_fixes.sql` — `84a2e0e2eabf1cf980589acdad6a24002b9332ad6bb90119b1a6d65eaa885e5d`
