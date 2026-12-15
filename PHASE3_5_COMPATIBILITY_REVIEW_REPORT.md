# Phase 3.5 — Migration 05 Compatibility & Catalog Verification Report

**Project:** Shri Sundarkand Mandal Management App (`shri-sundarkand-mandal-management`)  
**Scope:** Compatibility and PostgreSQL catalog verification of `supabase/migrations/05_phase3_1_preflight_and_ledger_alignment.sql`, plus cross-migration compatibility inspection across `01`–`07`.  
**Execution Status:** Strictly static SQL review and verification only. **No SQL was executed, no live Supabase/PostgreSQL database was contacted, and no frontend source, `localStorage`, `IndexedDB`, or existing backup files were modified.**

---

## Final Recommendation

**`STATIC REVIEW PASS`** (for static SQL, TypeScript, and build verification; staging PostgreSQL runtime execution tests remain mandatory before production rollout).

---

## Changed Files & Backup Location

- **Pre-edit Backup Directory (preserved untouched):** `backups/pre_phase3_5_sql_20261210_095723`
  - Contains `supabase_migrations/*.sql` (`01`–`07`) and `PHASE3_2_SQL_CORRECTION_REPORT.md`, `PHASE3_3_FINAL_SQL_REVIEW_REPORT.md`, `PHASE3_4_TARGETED_SQL_CORRECTIONS_REPORT.md`.
- **Modified Migration File (1 file):**
  - `supabase/migrations/05_phase3_1_preflight_and_ledger_alignment.sql`
- **New Report File (1 file):**
  - `PHASE3_5_COMPATIBILITY_REVIEW_REPORT.md`
- **Unchanged Migrations (verified byte-for-byte via SHA-256 against backup):**
  - `01_initial_schema.sql`
  - `02_security_hardening.sql`
  - `03_phase3_ledger_and_member_alignment.sql`
  - `04_phase3_rpc_rls_and_bootstrap.sql`
  - `06_phase3_1_rpc_rls_and_security_corrections.sql`
  - `07_phase3_2_workflow_and_integrity_fixes.sql`

---

## Findings & Corrections Implemented in Migration 05

### 1. Existing Table & Altered-Column Compatibility
- **Prior Gap:** Section 8 used `CREATE TABLE IF NOT EXISTS public.mandal_settings` and `CREATE TABLE IF NOT EXISTS public.mandal_directory_members`, and Sections 3–8 used `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. In PostgreSQL, both clauses silently no-op if a table or column already exists—even with wrong data types, missing `NOT NULL`, missing defaults, missing PKs/CHECKs, or disabled RLS.
- **Fix Applied (`Section 10.1`, `10.2`, `10.4`):** Added transactional post-DDL catalog verification inside `BEGIN ... COMMIT` (automatically rolling back Migration 05 on any mismatch):
  - Verifies every required column, `pg_type.typname` (`uuid`, `text`, `int4`, `bool`, `citext`, `date`, `timestamptz`), `attnotnull`, and `atthasdef` across `mandals`, `mandal_members`, `programs`, `transactions`, `mandal_invitations`, `admin_approvals`, `mandal_settings`, `mandal_directory_members`, and `monthly_archives` (preserving nullable `transactions.tx_type` when unclassified legacy rows exist).
  - Verifies primary keys (`mandal_settings(mandal_id)`, `mandal_directory_members(id)`), constant `DEFAULT` expressions on critical status/flag columns, exact semantic `CHECK` constraints on `mandal_settings.default_payment_mode` (`CASH`, `BANK`, `UPI`) and `mandal_settings.default_scope` (`REGULAR`, `PROGRAM`), valid index `idx_mandal_directory_members_mandal`, and `relrowsecurity = true` on all 12 public application tables.

### 2. Existing-Column Foreign Keys
- **Prior Gap:** `ALTER TABLE ... ADD COLUMN IF NOT EXISTS col uuid REFERENCES ...` skips creating the foreign-key constraint if `col` already existed in a pre-migration database without the FK or with a different target/delete action.
- **Fix Applied (`Section 10.3`):** Verifies all 35 required foreign-key constraints across all 12 application tables (`pg_constraint` `contype = 'f'`, exact ordered `conkey` and `confkey`, `confrelid`, `confdeltype` `'c'`/`'n'`/`'r'`, `condeferrable = false`, and `convalidated = true` except `fk_transactions_mandal_program` which may be `NOT VALID` until legacy remediation). Explicitly fails closed if any required FK is missing, wrongly targeted, deferrable, or configured with the wrong `ON DELETE` action.

### 3. Constraint & Index Semantics
- **Prior Gap:** Section 2.5 preflight relied on regex token checks (`!~* 'INCOME'`, `!~ '2'`, `!~* 'is_active\s*=\s*true'`), did not check `convalidated`, `condeferrable`, `indisvalid`, `indisready`, `indexprs IS NULL`, or `indnatts = indnkeyatts` (`INCLUDE` columns), and used `^CHECK \((.*)\)$` which failed to match `NOT VALID` constraints.
- **Fix Applied (`Section 2.5`):**
  - Constraints 1–10 now verify `convalidated = true` (where expected), `condeferrable = false` (for UNIQUE/FK constraints), backing `pg_index` health (`indisvalid`, `indisready`, `indexprs IS NULL`, `indnatts = indnkeyatts`), syntactic allowlists (preventing SQL injection/unsupported operators while supporting `(?:\s+NOT\s+VALID)?` on `chk_transactions_cancel_reason`), exact literal sets, and dynamic truth-table probes via `EXECUTE format(...)`.
  - Indexes 1–6 now verify `indisvalid`, `indisready`, `indexprs IS NULL`, `indnatts = indnkeyatts` (rejecting hidden `INCLUDE` columns), exact ordered key columns (`u.ord <= i.indnkeyatts`), syntactic allowlists, and truth-table predicate equivalence probes.

### 4. Receipt Suffix Overflow Protection
- **Prior Gap:** Sections 2.2 and 6 cast `(substring(receipt_number FROM '^REC-([0-9]+)$'))::numeric` before comparing against `9223372036854775806`, risking numeric conversion issues on arbitrarily long digit strings and needlessly rejecting long zero-padded values.
- **Fix Applied (`Section 2.2` & `Section 6`):** Replaced all `::numeric` casts with pure text normalization (`COALESCE(NULLIF(ltrim(substring(receipt_number FROM '^REC-([0-9]+)$'), '0'), ''), '0')`) followed by string-length and equal-length lexicographic comparison (`length(trimmed_digits) > 19` or `(length = 19 AND trimmed_digits > '9223372036854775806')`). Zero-padded valid receipts such as `REC-00000000000000000000001` are preserved and safely cast to `bigint`; arbitrarily huge suffixes fail preflight cleanly without numeric overflow; `receipt_counters` synchronization remains strictly monotonic upward (`GREATEST`).

### 5. Invitation Unique-Index Replacement
- **Prior Gap:** Section 7 matched `(mandal_id, email)` constraints/indexes using `ORDER BY a.attname` (which matched reordered `(email, mandal_id)`), did not check `indnatts` vs `indnkeyatts` (`INCLUDE` columns), `indexprs`, or `condeferrable`, and Section 2.3 skipped duplicate active-invitation checks without checking `indisvalid`.
- **Fix Applied (`Section 2.3` & `Section 7`):**
  - Section 2.3 checks `i.indisvalid = true` on `uq_mandal_invitations_active_email` before skipping duplicate scans.
  - Section 7 inspects every `UNIQUE` constraint (`contype = 'u'`) and standalone `UNIQUE` index on `public.mandal_invitations` involving `mandal_id` or `email` (excluding `uq_mandal_invitations_active_email` and `uq_mandal_invitations_token_hash`). It drops **only** the exact non-deferrable, non-partial, non-expression, zero-`INCLUDE`, ordered `(mandal_id, email)` definition from `01_initial_schema.sql`, and **fails closed** with an explicit exception if any partial, expression, reordered, `INCLUDE`-column, or deferrable variant is present.

### 6. Cross-Migration Compatibility (`01`–`07`) & Migration Safety
- Preserves all historical records; never guesses or auto-classifies `tx_type`.
- Preserves RLS, grants, triggers (`prevent_audit_log_mutation`), and idempotency for both clean-install (`01 -> 02 -> 05 -> 06 -> 07`) and legacy-upgraded (`01 -> 02 -> 03 -> 04 -> 05 -> 06 -> 07`) paths.
- Excludes `uq_mandal_invitations_token_hash` (introduced in `07`) and preserves `chk_admin_approvals_status` (`07`) and `enforce_scoped_actor_attribution` triggers (`07`) when re-run idempotently.

---

## Verification Ledger (Static Checks vs. Runtime Tests)

| Check Type | Scope | Result |
|---|---|---|
| Static Byte-for-Byte Integrity | `01`, `02`, `03`, `04`, `06`, `07` vs `backups/pre_phase3_5_sql_20261210_095723` | **PASSED** (exact SHA-256 match) |
| Static SQL Structure & Balance | `01`, `02`, `05`, `06`, `07` (`BEGIN`/`COMMIT`, `$$` parity, quotes/parens balance, zero `DROP TABLE`/`TRUNCATE`) | **PASSED** |
| Static Pattern Verification (`05`) | Zero `::numeric` casts, no hardcoded `mandal_invitations_mandal_id_email_key`, Section 10 present | **PASSED** |
| TypeScript Check (`npx tsc --noEmit`) | Frontend codebase unaffected | **PASSED** |
| Build Check (`compile_applet` / `npm run build`) | Frontend bundle unaffected | **PASSED** |
| Live PostgreSQL / Supabase Execution | Execution against `pg_catalog` & `auth.users` | **NOT RUN (prohibited in this phase)** |

---

## Outstanding Risks & Staging-Only Test Plan

### Outstanding Risks (Static-Only Review Limits)
1. Dynamic SQL expressions in `Section 2.5` and `Section 10.2` (`EXECUTE format(...)`) could fail at runtime if an unexpected staging environment created a custom `CHECK` constraint using non-standard casts/operators outside the syntactic allowlist (which intentionally fails closed).
2. `Section 10.3` assumes `auth.users` exists in the `auth` schema (standard on Supabase PostgreSQL) and fails closed if any pre-existing column lacks its expected foreign key—requiring DBA remediation before re-running.
3. No PostgreSQL parser executed `05` in this workspace; exact catalog compatibility must be verified on a disposable staging database.

### Staging-Only Test Plan (Before Production)
1. **Clean Install Path:** Restore empty Supabase-compatible staging DB (`auth.users`, `extensions`/`public` `citext`, `realtime.messages`) and execute `01 -> 02 -> 05 -> 06 -> 07`. Confirm zero errors and expected catalog state.
2. **Idempotent Re-run Path:** Re-run `05 -> 06 -> 07` on the migrated staging DB (and also test `01 -> 02 -> 03 -> 04 -> 05 -> 06 -> 07`) to confirm full repeatability.
3. **Receipt Overflow & Zero-Padding Test:** Insert seeded legacy test rows in staging transaction rollback test: `REC-00000000000000000000001` (must succeed and sync counter to `>= 2`), `REC-9223372036854775806` (must succeed), `REC-9223372036854775807` and 30-digit `REC-999...` (must fail preflight cleanly without `numeric` overflow).
4. **Negative Catalog Compatibility Tests (Rollback Verification):** In disposable staging tests inside rolled-back transactions, verify `05` fails closed on:
   - Pre-existing `mandal_settings` with missing column, wrong `default_payment_mode` CHECK, or disabled RLS.
   - Pre-existing `programs.created_by` column lacking its `auth.users(id) ON DELETE SET NULL` FK.
   - Pre-existing `mandal_invitations` unique index with `INCLUDE` column, partial predicate, expression key (`lower(email::text)`), or `(email, mandal_id)` column order.
   - Pre-existing `chk_transactions_tx_type` with extra enum literal or unvalidated (`NOT VALID`) status.
