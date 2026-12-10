# Phase 3.3 — Final Static SQL Correction and Verification Report

**Project**: Shri Sundarkand Mandal Management App (`cmccivil4-sys/shri-sundarkand-mandal-management`)  
**Scope**: Final independent static review and correction pass on `05_phase3_1_preflight_and_ledger_alignment.sql`, `06_phase3_1_rpc_rls_and_security_corrections.sql`, and `07_phase3_2_workflow_and_integrity_fixes.sql`  
**Safety Confirmation**:
- **No SQL was executed** and **no live Supabase or PostgreSQL instance was contacted**.
- Historical migrations **`01`–`04` remain byte-for-byte untouched**.
- All prior backups were preserved, and a new pre-edit SQL backup was created at `backups/pre_phase3_3_sql_20261210_094001/`.
- **No frontend source files, `.env*` files, `localStorage`, or IndexedDB data were modified**, and no secrets were printed or requested.

---

## 1. Complete List of Changed Files

1. `supabase/migrations/05_phase3_1_preflight_and_ledger_alignment.sql` (updated from 523 to 908 lines)
2. `supabase/migrations/06_phase3_1_rpc_rls_and_security_corrections.sql` (updated from 2,455 to 2,463 lines)
3. `supabase/migrations/07_phase3_2_workflow_and_integrity_fixes.sql` (updated from 1,026 to 1,212 lines)
4. `PHASE3_3_FINAL_SQL_REVIEW_REPORT.md` (newly created review deliverable)

---

## 2. Before / After Correction Table

| # | Area & File | Before (Phase 3.2) | After (Phase 3.3) |
| :--- | :--- | :--- | :--- |
| **1** | **NULL `p_tx_type` & 3-valued `NOT IN` / `<>` checks** (`07` & `06`) | `07` `classify_legacy_transaction()` used `IF p_tx_type NOT IN ('INCOME', 'EXPENSE')` — evaluating to `NULL` (falsy) when `p_tx_type IS NULL`, silently keeping `tx_type = NULL` and writing a false audit entry. Similar bare `NOT IN` / `<>` checks existed in `edit_mandal_transaction()`, `review_expense_transaction()`, `remediate_legacy_transaction()`, `invite_member_to_mandal()`, `withdraw_admin_approval()`, and `06` RPCs. | Changed to explicit NULL-rejecting guards (`p_tx_type IS NULL OR p_tx_type NOT IN (...)`, `IS DISTINCT FROM`, `p_role IS NULL OR p_role <> 'member'`, `p_active IS NULL`) across `07` and `06` (`create_mandal_transaction`, `submit_expense_for_approval`, `review_expense_transaction`, `edit_mandal_transaction`, `classify_legacy_transaction`, `upsert_mandal_settings`, `protect_transaction_immutable_fields`, `invite_member_to_mandal`, `set_mandal_member_status`). |
| **2** | **`enforce_scoped_actor_attribution()`** (`07` lines `939–984`) | `IF OLD.created_by IS NOT NULL AND NEW.created_by IS DISTINCT FROM OLD.created_by` allowed an authenticated caller to alter `created_by` when `OLD.created_by IS NULL`; also lacked explicit rejection for `auth.uid() IS NULL` under `anon`/`authenticated` roles and lacked documented `service_role`/DBA behavior. | Separated contexts: (a) `auth.uid() IS NOT NULL`: forces `created_by` & `updated_by` to `auth.uid()` on `INSERT`, blocks **any** `NEW.created_by IS DISTINCT FROM OLD.created_by` (including `NULL -> non-NULL`) on `UPDATE`, preserves `mandal_id`, and sets `updated_by := auth.uid()`; (b) `auth.uid() IS NULL AND current_user IN ('anon', 'authenticated')`: raises exception; (c) trusted `service_role`/DBA (`auth.uid() IS NULL` otherwise): honors service `created_by` on `INSERT`, preserves `mandal_id` and non-NULL `OLD.created_by` on `UPDATE`, and allows controlled `NULL -> non-NULL` backfill. |
| **3** | **`admin_approvals` status CHECK replacement** (`07` lines `883–954`) | `DO $$` loop scanned constraints with `pg_get_constraintdef(c.oid) ILIKE '%status%' AND ILIKE '%PENDING%'` and silently skipped if nothing matched. | Replaced with strict `pg_constraint` + `pg_attribute` lookup matching **only** `contype = 'c'` with `array_length(c.conkey, 1) = 1` bound to column `'status'`. Preserves `admin_approvals_action_type_check` and `chk_diff_approver`. Fails safely (`RAISE EXCEPTION`) if count is `0` or `> 1` or definition is unexpected, while remaining idempotent once `chk_admin_approvals_status` exists with `'WITHDRAWN'`. |
| **4** | **Realtime broadcast topic UUID regex** (`07` lines `1097–1113`) | Used loose `^mandal:([a-fA-F0-9\-]{36})$`, which could accept misplaced hyphens inside 36 characters and cause runtime `::uuid` cast errors or non-canonical matches. | Replaced in both `realtime_broadcast_subscribe` and `realtime_broadcast_publish` with exact canonical 8-4-4-4-12 UUID regex: `^mandal:([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})$`. |
| **5** | **`05` Preflight diagnostics** (`05` lines `63–509`) | Checked duplicate program `(mandal_id, name, date)`, blank/duplicate `receipt_number`, duplicate active invites, and notices for `NOT VALID` constraints / NULL `tx_type`, but lacked checks for invalid non-NULL `tx_type`, `REC-<digits>` values exceeding `bigint` capacity (`max_num + 1`), or pre-existing constraints/indexes sharing expected names with mismatched definitions. | Added blocking preflight checks in `05` for: (a) `tx_type IS NOT NULL AND tx_type NOT IN ('INCOME', 'EXPENSE')`; (b) `(substring(receipt_number FROM '^REC-([0-9]+)$'))::numeric > 9223372036854775806` (also guarded Section 6 loop); and (c) catalog validation (`pg_constraint` / `pg_index`) for all `10` constraints and `6` indexes managed by `05`. |
| **6** | **Invitation expiry & token handling** (`07` lines `715–875`, verified against `06` `accept_invitation` & `05` `uq_mandal_invitations_active_email`) | Auto-revoked expired unused rows before re-invite and excluded `expires_at <= now()` from capacity count, but did not reject internal whitespace or duplicate `token_hash` values and did not log superseded expired invitation IDs. | Preserved `uq_mandal_invitations_active_email` (`WHERE used = false AND revoked_at IS NULL`) and `mandals FOR UPDATE` lock; verified `accept_invitation()` (`06`) rejects `expires_at <= now()`, `revoked_at IS NOT NULL`, and `used`; added `p_email::text ~ '\s'` check, duplicate `token_hash` conflict guard, and `superseded_expired_invitation_ids` audit logging in `MEMBER_INVITED`. |
| **7** | **`get_legacy_reconciliation_status()` JSON contract** (`07` lines `88–172`) | Returned all 6 keys from `06` plus 3 remediation keys, changing `is_fully_reconciled` to include `remediation_required_count = 0` without documenting the semantics or exposing a pure `tx_type`-only indicator. | Preserved all `6` `06` keys (`unclassified_active_count`, `unclassified_cancelled_count`, `unclassified_total_count`, `unclassified_active_amount`, `unclassified_with_receipt_count`, `is_fully_reconciled`) + the `3` remediation defect counters, added `is_tx_type_reconciled` (`unclassified_total_count = 0`), and documented in SQL comments why `is_fully_reconciled` requires both zero unclassified `tx_type` rows and zero remediation defects. |
| **8** | **Function `EXECUTE` permissions (`01`–`07`)** (`06` & `07` lines `1115–1210`) | RPCs ran `REVOKE EXECUTE ... FROM PUBLIC`, which in Supabase/PostgreSQL does **not** revoke direct `EXECUTE` privileges granted to `anon` by default privileges. | Updated every non-trigger RPC in `06` (`28`) and `07` (`8`) to `REVOKE EXECUTE ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated;`, and added Section 7 in `07` revoking `PUBLIC, anon` across all `23` remaining `06` non-trigger RPCs (`31` total active non-trigger RPCs covered), leaving all `5` trigger functions untouched. |

---

## 3. Comprehensive Static Verification Summary

### A. Function Signatures & Overload Alignment (`01` → `02` → `05` → `06` → `07`)
- **Total active functions after `07`**: `36` (`31` non-trigger RPCs + `5` trigger functions: `prevent_audit_log_mutation()`, `enforce_created_by()`, `protect_transaction_immutable_fields()`, `protect_scoped_ownership_immutable()` [unattached after `07`], and `enforce_scoped_actor_attribution()`).
- **Overloads**: `06` explicitly drops legacy `02` signatures `public.get_admin_invitations()` and `public.create_mandal_transaction(uuid, date, text, text, numeric, text, text, uuid, text, boolean)` before creating the updated signatures. All `5` RPCs replaced by `07` match `06` signatures identically (`0` stale overloads).

### B. `SECURITY DEFINER`, `SET search_path = ''`, and `citext` Safety
- All functions defined in `05` (`1`), `06` (`31`), and `07` (`9`) declare `SECURITY DEFINER SET search_path = ''` and use schema-qualified `public.*` and `auth.*` identifiers.
- `0` `::citext` casts exist inside `SET search_path = ''` function bodies (`citext` appears only in DDL/parameter signatures where type resolution occurs at creation time).

### C. Function Privileges (`REVOKE` / `GRANT`)
- Verified across `07` that **all `31` non-trigger RPCs** execute `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon;` and `GRANT EXECUTE ON FUNCTION ... TO authenticated;`.
- Trigger functions have no client `EXECUTE` grant changes.

### D. RLS, Table Grants, & Realtime Isolation
- `06` enables RLS on all `12` `public.*` tables and resets table privileges with `REVOKE ALL PRIVILEGES ... FROM PUBLIC, anon, authenticated;` before granting minimal access strictly to `authenticated`.
- `transactions`, `admin_audit_log`, `mandal_invitations`, `mandal_members`, `mandals`, `mandal_settings`, `receipt_counters`, and `monthly_archives` forbid direct client `INSERT`/`UPDATE`/`DELETE`.
- `07` updates `realtime.messages` policies conditionally (`pg_tables` + `to_regprocedure('realtime.topic()') IS NOT NULL`) using non-probing `is_current_member(...)` / `is_current_admin(...)` and the strict canonical UUID regex.

### E. Migration Ordering & Idempotency
- Intended clean-install order remains: `01_initial_schema.sql` → `02_security_hardening.sql` → `05_phase3_1_preflight_and_ledger_alignment.sql` → `06_phase3_1_rpc_rls_and_security_corrections.sql` → `07_phase3_2_workflow_and_integrity_fixes.sql` (`03` and `04` remain superseded, while remaining upgrade-compatible if already applied).
- Verified structural integrity statically across `01`–`07`: outer `BEGIN;` / `COMMIT;` present in `02`–`07`, even `$$` counts (`16`, `64`, `22` in `05`, `06`, `07`), balanced parentheses (`bal = 0, min = 0` across all `7` files), and `0` `DROP TABLE` / `TRUNCATE` statements.

### F. Build Sanity Checks (Not SQL Runtime Verification)
- `npx tsc --noEmit` exited `0` and `compile_applet` (`npm run build`) succeeded, confirming frontend code was unaffected. **These frontend build checks do not validate PostgreSQL SQL execution.**

---

## 4. Unresolved Risks & Required PostgreSQL / Supabase Staging Tests

Because no SQL was executed against PostgreSQL or Supabase during Phase 3.3, the following behaviors remain statically verified only and **must** be executed on a disposable staging database (with pre-migration snapshot) before authorizing staging/production rollout:

1. **Full Clean & Legacy Upgrade Chains**: Run `01 → 02 → 05 → 06 → 07` on a clean instance and re-run `05 → 06 → 07` to verify idempotency and `05` preflight catalog assertions (including synthetic failure tests for invalid `tx_type`, `REC-9223372036854775807` overflow, and mismatched pre-existing constraint/index names).
2. **`anon` & `authenticated` RPC Permission Matrix**: Query `pg_proc` / `has_function_privilege('anon', oid, 'EXECUTE')` across all `31` non-trigger RPCs to verify `anon` returns `false` and `authenticated` returns `true`, and confirm direct PostgREST `anon` calls fail with permission denied.
3. **NULL Parameter & 3-Valued Logic Tests**: Invoke `classify_legacy_transaction(tx_id, NULL, 'reason')`, `edit_mandal_transaction(..., NULL, ...)`, `review_expense_transaction(tx_id, NULL)`, `remediate_legacy_transaction(..., p_scope => NULL/invalid)`, and `invite_member_to_mandal(..., NULL, ...)` and confirm clean exceptions without side effects or audit pollution.
4. **Trigger Context Tests for `enforce_scoped_actor_attribution()`**: Test `programs` and `mandal_directory_members` under (a) authenticated `INSERT`/`UPDATE` attempting to spoof `created_by` (both non-NULL and `NULL -> non-NULL`), (b) simulated missing-sub `authenticated`/`anon` (`auth.uid() IS NULL`) rejection, and (c) `service_role` / `postgres` `INSERT` and `NULL -> non-NULL` `created_by` backfill vs blocked non-NULL `created_by` alteration.
5. **Migration `07` Status Constraint & Realtime Policies**: Confirm `admin_approvals_action_type_check` and `chk_diff_approver` remain intact alongside `chk_admin_approvals_status`, verify `withdraw_admin_approval()`, and test `realtime.messages` RLS with valid uppercase/lowercase UUID topics, malformed 36-char strings with misplaced hyphens (must reject), and cross-Mandal topics.
6. **Invitation Expiry & Concurrency**: Test inviting Person B, letting the invite expire, inviting Person C at full `max_authorized_members` capacity (expired invite must not block C), re-inviting Person B (`superseded_expired_invitation_ids` logged in `admin_audit_log`), rejecting duplicate `token_hash`, and rejecting expired `accept_invitation()`.
7. **Post-Reconciliation Column Locking**: Once `get_legacy_reconciliation_status()` reports `is_fully_reconciled = true` across all Mandals, test `VALIDATE CONSTRAINT chk_transactions_cancel_reason`, `VALIDATE CONSTRAINT fk_transactions_mandal_program`, and `ALTER TABLE public.transactions ALTER COLUMN tx_type SET NOT NULL;`.

---

**Final Status**: `STATIC REVIEW PASS — READY FOR STAGING TEST PLAN`
