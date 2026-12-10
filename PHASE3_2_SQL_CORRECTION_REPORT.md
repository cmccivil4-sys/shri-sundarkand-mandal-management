# Phase 3.2 — SQL Correction Report (`07_phase3_2_workflow_and_integrity_fixes.sql`)

**Project**: Shri Sundarkand Mandal Management App (`cmccivil4-sys/shri-sundarkand-mandal-management`)  
**Target Environment**: Supabase (PostgreSQL) — Static Review & Patch Generation Only  
**Safety Status**: **No SQL was executed**, **no live Supabase database was contacted**, **existing migrations `01`–`06` and backups (`backups/pre_phase3_sql_20261210_080202`) were preserved unmodified**, and **no frontend code, `localStorage`, IndexedDB, or environment files were altered**.

---

## 1. Exact Files Inspected

### Active Clean-Install Chain
- `supabase/migrations/01_initial_schema.sql` (135 lines)
- `supabase/migrations/02_security_hardening.sql` (1,013 lines)
- `supabase/migrations/05_phase3_1_preflight_and_ledger_alignment.sql` (523 lines)
- `supabase/migrations/06_phase3_1_rpc_rls_and_security_corrections.sql` (2,455 lines)

### Historical Comparison Only (Superseded)
- `supabase/migrations/03_phase3_ledger_and_member_alignment.sql` (269 lines)
- `supabase/migrations/04_phase3_rpc_rls_and_bootstrap.sql` (2,039 lines)

### Newly Created Deliverable
- `supabase/migrations/07_phase3_2_workflow_and_integrity_fixes.sql` (1,026 lines)

---

## 2. Exact Functions, Triggers, Policies, and Constraints Changed or Added in `07`

| Object Type | Name | Action | Exact Line Reference (`07`) |
| :--- | :--- | :--- | :--- |
| RPC Function | `public.get_legacy_remediation_queue(uuid)` | **Added** | `19–86` |
| RPC Function | `public.get_legacy_reconciliation_status(uuid)` | **Replaced** (same signature as `06`) | `88–162` |
| RPC Function | `public.remediate_legacy_transaction(uuid, text, text, text, uuid)` | **Added** | `165–318` |
| RPC Function | `public.classify_legacy_transaction(uuid, text, text, text, text, text, text, text)` | **Replaced** (same signature as `06`) | `320–444` |
| RPC Function | `public.edit_mandal_transaction(uuid, date, text, text, numeric, text, text, uuid, text, text, text, text, text, text)` | **Replaced** (same signature as `06`) | `450–616` |
| RPC Function | `public.review_expense_transaction(uuid, text, text)` | **Replaced** (same signature as `06`) | `619–697` |
| RPC Function | `public.invite_member_to_mandal(uuid, citext, text, text, timestamptz)` | **Replaced** (same signature as `06`) | `703–840` |
| Constraint | `chk_admin_approvals_status` on `public.admin_approvals` | **Replaced dynamically** (`CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'))`) | `847–875` |
| RPC Function | `public.withdraw_admin_approval(uuid, text)` | **Added** | `877–944` |
| Trigger Function | `public.enforce_scoped_actor_attribution()` | **Added** | `950–979` |
| Triggers | `trg_programs_actor_attribution`, `trg_directory_members_actor_attribution` (replacing `trg_programs_protect_ownership`, `trg_directory_members_protect_ownership`) | **Replaced** | `981–994` |
| RLS Policies | `realtime_broadcast_subscribe`, `realtime_broadcast_publish` on `realtime.messages` | **Conditionally Replaced** | `1000–1024` |

*(Unchanged in `06`: `protect_transaction_immutable_fields()`, `chk_transactions_cancel_reason`, `fk_transactions_mandal_program`, and all `12` `public.*` table RLS policies/grants remain intact.)*

---

## 3. M1 — Legacy Cancelled & Invalid-Program Remediation Workflow and Audit Behavior

### Root Problem Verified in `05` & `06`
- `05` lines `314–333` create `chk_transactions_cancel_reason` and `fk_transactions_mandal_program` as `NOT VALID` so pre-existing inconsistent rows do not abort deployment.
- In PostgreSQL, `NOT VALID` skips only existing untouched rows during `ALTER TABLE`; any `UPDATE` on a row re-validates all `CHECK` and `FOREIGN KEY` constraints on that row.
- Consequently, calling `classify_legacy_transaction()` (`06` lines `1917–1932`) on a legacy row with `cancelled = true` and blank `cancel_reason` (or cross-Mandal `program_id`) fails constraint validation, while `edit_mandal_transaction()` (`06` lines `1585–1591`) blocks both `tx_type IS NULL` and `cancelled = true`.

### Implemented Remediation Workflow (`07` lines `19–444`)
1. **Queue & Status Visibility**:
   - `get_legacy_remediation_queue(p_mandal_id)` (`lines 19–86`) lists every transaction in the Mandal needing remediation (`has_blank_cancel_reason`, `has_invalid_program`) or classification (`needs_tx_type_classification`).
   - `get_legacy_reconciliation_status(p_mandal_id)` (`lines 88–162`) adds `blank_cancel_reason_count`, `invalid_program_count`, and `remediation_required_count`, and sets `is_fully_reconciled = true` only when both unclassified and defective counts reach `0`.
2. **Manual Remediation via `remediate_legacy_transaction()`** (`lines 165–318`):
   - Requires `auth.uid() IS NOT NULL`, `public.is_current_admin(v_old.mandal_id)`, `FOR UPDATE` row lock, and a non-empty `p_remediation_reason`.
   - Rejects rows that have neither a blank-`cancel_reason` nor an invalid/cross-Mandal `program_id` defect (preventing misuse on compliant transactions).
   - **No guessing**: requires explicit non-empty `p_cancel_reason` when `v_has_blank_cancel_reason` is true (never invents a default string), and refuses to overwrite an already valid `cancel_reason`.
   - When `v_has_invalid_program` is true, validates `p_scope IN ('REGULAR', 'PROGRAM')`; for `'PROGRAM'`, verifies replacement `p_program_id` exists in `public.programs` for `v_old.mandal_id`; for `'REGULAR'`, requires `p_program_id IS NULL`. Refuses to alter valid `scope`/`program_id`.
   - Preserves `id`, `mandal_id`, `tx_type`, `amount`, `date`, `category`, `description`, `payment_mode`, `receipt_number`, `receipt_required`, `created_by`, `created_at`, `cancelled`, `cancelled_at`, and `approved_at`.
   - Compatible with `protect_transaction_immutable_fields()` without disabling any constraint or trigger.
   - Inserts immutable `LEGACY_TRANSACTION_REMEDIATED` entry in `public.admin_audit_log` containing `actor_user_id`, `actor_email`, `transaction_id`, `reason`, `defects_remediated`, `before`, and `after` JSONB payloads.
3. **Pre-Classification Gate in `classify_legacy_transaction()`** (`lines 364–376`):
   - Checks for blank `cancel_reason` on cancelled rows and invalid/cross-Mandal `program_id` **before** attempting `UPDATE`, raising explicit instructions to run `remediate_legacy_transaction()` first.

---

## 4. M2 — Pending Expense Editing Lock & Approval Separation

### Inspected Logic in `06`
- `edit_mandal_transaction()` (`06` lines `1585–1596`) previously blocked `tx_type IS NULL`, `cancelled = true`, and `approval_status = 'REJECTED'`, leaving `approval_status = 'PENDING'` editable by admins.
- `review_expense_transaction()` (`06` lines `1506–1512`) only blocked `v_admin_count >= 2 AND v_tx.created_by = auth.uid()`. Because `edit_mandal_transaction()` updates `updated_by = auth.uid()` without changing `created_by`, an admin could modify a member's `PENDING` expense and immediately self-approve it.

### Implemented Enforcement (`07` lines `450–697`)
1. **Disallow Editing `PENDING` Expenses** (`07` lines `499–501`):
   - `edit_mandal_transaction()` now explicitly rejects `v_old.approval_status = 'PENDING'` with:  
     `'Pending expense requests cannot be edited; reject or cancel the request and resubmit it through the authorized workflow.'`
2. **Reviewer/Modifier Separation in `review_expense_transaction()`** (`07` lines `656–666`):
   - Preserves dual-admin creator separation (`IF v_admin_count >= 2 AND v_tx.created_by = auth.uid()`).
   - Additionally blocks **any** reviewer who personally modified a `PENDING` transaction (e.g., an expense edited prior to applying `07`): `IF v_tx.updated_by IS NOT NULL AND v_tx.updated_by = auth.uid() THEN RAISE EXCEPTION ...`.
   - Note: Verified that `submit_expense_for_approval()` (`06` lines `1413–1448`) leaves `updated_by = NULL`, so `updated_by` on a `PENDING` expense is only non-null when modified after submission.

---

## 5. L1–L5 Status Summary

| Item | Status | Implementation & Rationale |
| :--- | :--- | :--- |
| **L1** | **Fixed** (`07` lines `383–406`) | `classify_legacy_transaction()` wraps `UPDATE` in `BEGIN ... EXCEPTION WHEN OTHERS` and resets `app.legacy_tx_classification` to `'false'` (`is_local = true`) both immediately after `UPDATE` and on error. |
| **L2** | **Fixed** (`07` lines `1000–1024`) | Conditional Realtime block checks both `pg_tables` (`realtime.messages`) AND `to_regprocedure('realtime.topic()') IS NOT NULL`, and uses case-insensitive hex regex `^mandal:([a-fA-F0-9\-]{36})$`. |
| **L3** | **Fixed** (`07` lines `760–771`) | Inside `invite_member_to_mandal()` (holding `mandals FOR UPDATE` lock after verifying `is_current_admin`), rejects inviting emails already linked to an active `mandal_members` user in the same Mandal, preventing wasted `2–5` capacity slots. Also rejects leading/trailing email whitespace without using `::citext` under `SET search_path = ''`. |
| **L4** | **Fixed** (`07` lines `847–944`) | Dynamically widens `admin_approvals` status `CHECK` constraint (`chk_admin_approvals_status`) to include `'WITHDRAWN'`, and adds `withdraw_admin_approval(p_approval_id, p_reason)` restricted strictly to active admins where `auth.uid() = v_app.requested_by` and `status = 'PENDING'`, preserving `approved_by = NULL` (`chk_diff_approver`) and logging `ADMIN_APPROVAL_WITHDRAWN`. |
| **L5** | **Partially Fixed / Intentionally Deferred** (`07` lines `950–994`) | **Fixed**: Replaced `protect_scoped_ownership_immutable()` on `programs` and `mandal_directory_members` with `enforce_scoped_actor_attribution()`, auto-populating `created_by`/`updated_by` on authenticated `INSERT` and enforcing `mandal_id`/`created_by` immutability + `updated_by` on `UPDATE`. **Intentionally Deferred**: Did **not** widen `profiles_select` (`06` lines `2280–2293`) for deactivated members, avoiding unnecessary exposure of former members' personal profile rows while keeping attribution in `admin_audit_log` and `mandal_directory_members`. |

---

## 6. `SECURITY DEFINER`, `search_path`, `REVOKE`/`GRANT`, RLS & Mandal-Isolation Review

- All `9` functions created/replaced in `07` (`8` RPCs + `1` trigger function) declare `SECURITY DEFINER SET search_path = ''` and use schema-qualified `public.*` and `auth.*` references (`0` unqualified table references, `0` `::citext` casts inside `SET search_path = ''` bodies).
- All `8` non-trigger RPCs explicitly run `REVOKE EXECUTE ... FROM PUBLIC; GRANT EXECUTE ... TO authenticated;` and derive caller identity solely from `auth.uid()` / `auth.users`.
- Zero direct table `GRANT`s were added or relaxed; `transactions`, `admin_audit_log`, `admin_approvals`, and `mandal_invitations` remain protected against direct client writes.
- Every RPC checks `public.is_current_admin(...)` against the target row's `mandal_id` (derived from `FOR UPDATE` table lookup, never trusting client-passed roles or `mandal_id` on existing row IDs).

---

## 7. Dependency & Execution Order

- **Intended Clean-Install Sequence (Unchanged & Verified)**:
  `01_initial_schema.sql` $\rightarrow$ `02_security_hardening.sql` $\rightarrow$ `05_phase3_1_preflight_and_ledger_alignment.sql` $\rightarrow$ `06_phase3_1_rpc_rls_and_security_corrections.sql` $\rightarrow$ `07_phase3_2_workflow_and_integrity_fixes.sql`
  *(Historical drafts `03` and `04` remain superseded and should not be run on clean installs; if `03` & `04` already ran in staging, `05 -> 06 -> 07` upgrades cleanly in-place.)*
- **Function Overload Check**: All `5` functions replaced from `06` (`get_legacy_reconciliation_status`, `classify_legacy_transaction`, `edit_mandal_transaction`, `review_expense_transaction`, `invite_member_to_mandal`) match `06`'s parameter type signatures identically (`0` stale overloads). Trigger replacements cleanly drop `trg_programs_protect_ownership` and `trg_directory_members_protect_ownership` before attaching `trg_programs_actor_attribution` and `trg_directory_members_actor_attribution`.

---

## 8. Static Checks Performed

*(Static checks only — no SQL was executed against PostgreSQL/Supabase.)*
- Structural/AST checks across all `7` SQL files (`01`–`07`):
  - `0` unclosed `$$` dollar-quote tags.
  - Balanced parentheses (`delta = 0`, `min = 0`) and outer `BEGIN`/`COMMIT` transaction wrappers (`02`–`07`).
  - `0` `DROP TABLE` or `TRUNCATE` statements.
  - `0` missing `SET search_path = ''` or `REVOKE`/`GRANT` declarations on non-trigger RPCs.
  - `0` `::citext` casts or unqualified known table references inside `07` function bodies.
  - `0` stale overload mismatches against `06`.
- Frontend/build integrity sanity checks: `npx tsc --noEmit` (`exit 0`) and `npm run build` (`compile_applet` succeeded), confirming no frontend source files were affected.

---

## 9. Remaining Risks & Tests Requiring a Real PostgreSQL / Supabase Staging Environment

1. **Full Sequence Execution (`01 → 02 → 05 → 06 → 07`)**: Execute on a disposable staging Supabase/PostgreSQL instance (and test `01 → 02 → 03 → 04 → 05 → 06 → 07`) to confirm zero catalog errors.
2. **M1 Remediation & `VALIDATE CONSTRAINT`**: Seed legacy rows with `tx_type IS NULL`, `cancelled = true` + `cancel_reason IS NULL`, and cross-Mandal `program_id`; verify `classify_legacy_transaction()` blocks them cleanly, `remediate_legacy_transaction()` fixes them with audit entries, `classify_legacy_transaction()` subsequently succeeds and resets `app.legacy_tx_classification`, and `VALIDATE CONSTRAINT chk_transactions_cancel_reason` / `fk_transactions_mandal_program` pass once resolved.
3. **M2 Pending Expense Separation**: Verify `edit_mandal_transaction()` rejects `PENDING` expenses, and test `review_expense_transaction()` rejects a reviewer whose `auth.uid()` matches a pre-`07` `updated_by` on a `PENDING` expense as well as `created_by` under `admin_count >= 2`.
4. **L2–L5 Live Verification**: Test uppercase/lowercase `realtime.topic()` policies; test `invite_member_to_mandal()` rejection for active members and whitespace emails; test `withdraw_admin_approval()` (requester-only success, peer rejection, `chk_diff_approver` compatibility, audit entry); and confirm direct RLS `INSERT`/`UPDATE` on `programs` and `mandal_directory_members` auto-populates `created_by`/`updated_by`.
5. **Post-Reconciliation Locking**: Remember `transactions.tx_type` remains nullable only until `get_legacy_reconciliation_status()` confirms `unclassified_total_count = 0` across all Mandals, after which `ALTER TABLE public.transactions ALTER COLUMN tx_type SET NOT NULL;` should be executed.

---

## Final Recommendation

**STAGING GO / PRODUCTION NO-GO (Pending Staging Runtime Execution)**  
Migration `07_phase3_2_workflow_and_integrity_fixes.sql` cleanly resolves both Medium findings (`M1`, `M2`) and safely implements `L1`–`L4` + `L5` actor attribution without weakening RLS or adding table privileges. It is **GO for controlled staging execution** (after taking a pre-migration database snapshot) to run the live PostgreSQL test suite above before authorizing any production rollout.
