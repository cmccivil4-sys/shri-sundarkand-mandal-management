# Staging Test Matrix — Phase 4 Preparation (Section 5)

**Target Staging Project:** `project-staging` (`huxatfgikzdqptxpxbal`)  
**Migration Sequence:** `01 → 02 → 05 → 06 → 07`  
**Legend:** `PASSED` | `FAILED` | `BLOCKED` | `NOT TESTED`

---

## 1. Current Baseline Status (Preparation Pass)

| ID | Category | Test Case | Current Status | Prerequisite / Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **T-00a** | Application Build | `npx tsc --noEmit` passes cleanly | **PASSED** | Exited `0` on current workspace. |
| **T-00b** | Application Build | `vite build` (`compile_applet`) succeeds | **PASSED** | Built cleanly without modifying `src/`. |
| **T-00c** | Env & Reachability | Staging `.env.local` URL configured, `.gitignore` excludes `.env.local`, HTTPS/TCP `5432` reachable | **PASSED** | `auth/v1/health` & `rest/v1/` return `401 No API key`; `5432` reachable. |
| **T-00d** | Backup Gate | Pre-migration DB backup captured & verified restorable | **BLOCKED** | Missing CLI (`pg_dump`/`pg_restore`/`supabase`) & DB credentials. |

---

## 2. Database Connectivity & Migration Integrity

| ID | Category | Test Case | Status | Verification Criteria & Expected Outcome |
| :--- | :--- | :--- | :--- | :--- |
| **T-01** | Connectivity | Connect to `project-staging` as migration owner & inspect `public` tables | **BLOCKED** | Requires `psql`/Dashboard SQL Editor & staging DB credentials. Expect clean connection to `huxatfgikzdqptxpxbal`. |
| **T-02** | Migration Integrity | Execute clean install `01 → 02 → 05 → 06 → 07` on `project-staging` | **NOT TESTED** | Zero errors; 12 `public` tables, 36 functions, 35 FKs, `transactions.tx_type` `NOT NULL`, all RLS enabled. |
| **T-03** | Migration Integrity | Idempotent re-run of `05 → 06 → 07` after clean install | **NOT TESTED** | Zero errors; identical catalog state, `uq_mandal_invitations_token_hash` & `chk_admin_approvals_status` preserved. |
| **T-04** | Migration Integrity | Legacy upgrade simulation (`01 → 02` + seeded legacy rows → `05 → 06 → 07`) | **NOT TESTED** | `NULL tx_type` rows preserved as `NULL` (not guessed); `receipt_counters.next_counter` synced `>= max(REC-)+1`; `NOT VALID` constraints flag defects cleanly. |
| **T-05** | Migration Integrity | Negative preflight rollback tests (inside `BEGIN; ... ROLLBACK;`) | **NOT TESTED** | Duplicate programs, duplicate `token_hash`, `REC-9223372036854775807`, `int4` counter mismatch, or altered `admin_approvals` CHECK fail preflight and roll back atomically. |

---

## 3. Authentication, Authorization & RLS Isolation

| ID | Category | Test Case | Status | Verification Criteria & Expected Outcome |
| :--- | :--- | :--- | :--- | :--- |
| **T-06** | Authentication | Unverified user (`email_confirmed_at IS NULL`) calls `bootstrap_mandal()` / `accept_invitation()` | **NOT TESTED** | Both RPCs reject with email-verification error; verified user succeeds. |
| **T-07** | Authorization | `anon` calls any of the 31 non-trigger RPCs or reads/writes any of the 12 tables | **NOT TESTED** | All fail with `permission denied` (`REVOKE EXECUTE ... FROM PUBLIC, anon` + `REVOKE ALL` on tables). |
| **T-08** | Authorization | Authenticated probing via `is_member(other_uuid, mandal_id)` / `is_admin(other_uuid, mandal_id)` | **NOT TESTED** | Always returns `false` when `p_user IS DISTINCT FROM auth.uid()`. |
| **T-09** | RLS Policies | Cross-Mandal isolation across Mandal A vs Mandal B (`SELECT` on all 12 tables) | **NOT TESTED** | Zero rows from Mandal B visible to Mandal A members/admins; `mandal_invitations` denies all direct `SELECT`. |
| **T-10** | RLS Policies | Member vs Admin read/write boundaries (`admin_audit_log`, `admin_approvals`, `receipt_counters`, `programs`, `mandal_directory_members`) | **NOT TESTED** | Regular members cannot read `admin_audit_log`, `admin_approvals`, or `receipt_counters`, and cannot insert/update `programs` or `mandal_directory_members`. |
| **T-11** | RLS & Realtime | `realtime.messages` subscribe/publish on `mandal:<uuid>` vs malformed topic `mandal:bad` | **NOT TESTED** | Canonical UUID enforces `is_current_member` (SELECT) / `is_current_admin` (INSERT); invalid UUID casts/topics fail closed. |

---

## 4. CRUD, Triggers, Foreign Keys & Error Handling

| ID | Category | Test Case | Status | Verification Criteria & Expected Outcome |
| :--- | :--- | :--- | :--- | :--- |
| **T-12** | CRUD & Receipts | Concurrent `create_mandal_transaction()` with `p_receipt_required = true` | **NOT TESTED** | Allocates unique, sequential `REC-0001`, `REC-0002` with zero gaps/collisions and `INCOME` auto-`APPROVED`. |
| **T-13** | CRUD & Approvals | `submit_expense_for_approval()` → `edit_mandal_transaction()` (blocked) → `review_expense_transaction()` | **NOT TESTED** | `PENDING` edits rejected; with `>=2` admins, submitter or `updated_by` modifier cannot self-review; second admin approves/rejects cleanly. |
| **T-14** | CRUD & Audit | `edit_mandal_transaction()` and `cancel_mandal_transaction()` on `APPROVED` entries | **NOT TESTED** | Logs full `before`/`after` JSON diff and `changed_fields`; blank cancel reason fails; un-cancel blocked by trigger; physical `DELETE` blocked. |
| **T-15** | Triggers (`L5`) | `enforce_scoped_actor_attribution()` on `programs` & `mandal_directory_members` | **NOT TESTED** | Authenticated `INSERT` overwrites `created_by = auth.uid()`; `UPDATE` blocks `created_by` & `mandal_id` mutation; missing-`sub` PostgREST claim fails closed; `service_role` backfill of `NULL created_by` succeeds. |
| **T-16** | Invitations & Capacity | `invite_member_to_mandal()` + `accept_invitation()` + `revoke_invitation()` | **NOT TESTED** | Rejects inviting existing active members, duplicate active emails, and `> max_authorized_members (2–5)`; auto-revokes expired invites on re-invite; enforces `uq_mandal_invitations_token_hash`. |
| **T-17** | Dual-Admin Workflow | `promote_initial_co_admin()` → `request_admin_promotion()` → `withdraw_admin_approval()` / `approve_admin_promotion()` / `request_admin_removal()` | **NOT TESTED** | Requester can withdraw own `PENDING` request (`WITHDRAWN`); only peer admin approves/rejects; last active admin cannot be demoted or deactivated. |
| **T-18** | Foreign Keys | Cross-Mandal `program_id` on `transactions` & deleting a referenced program | **NOT TESTED** | `fk_transactions_mandal_program` rejects cross-Mandal program; `ON DELETE RESTRICT` + `programs_delete` policy block deleting referenced program. |
| **T-19** | Legacy & Audit Log | `remediate_legacy_transaction()` + `classify_legacy_transaction()` + `admin_audit_log` mutation test | **NOT TESTED** | Rejects `NULL tx_type` or `EXPENSE` with receipt; resets `app.legacy_tx_classification` GUC; `UPDATE`/`DELETE` on `admin_audit_log` always raises exception. |
| **T-20** | Error Handling | Invalid amounts (`<=0`), invalid scope/program combo, invalid `YYYY-MM` month, invalid SHA-256 checksum | **NOT TESTED** | Each RPC rejects with explicit validation exception and writes zero partial records. |

---

## 5. Application Integration & Phase 2 Regression

| ID | Category | Test Case | Status | Verification Criteria & Expected Outcome |
| :--- | :--- | :--- | :--- | :--- |
| **T-21** | App Integration | Populate staging `sb_publishable_...` key in `.env.local` and verify `supabase` client initializes (`!== null`) | **BLOCKED** | Blocked until `VITE_SUPABASE_PUBLISHABLE_KEY` is configured in `.env.local`. |
| **T-22** | App Integration | End-to-end frontend Auth + Mandal RPC wiring | **NOT TESTED** | Deferred to Phase 5 (frontend currently runs in Phase 2 local-only mode; no UI/service calls `supabase` yet). |
| **T-23** | Phase 2 Regression | LocalStorage + IndexedDB ledger CRUD, ZIP backup/verified restore, Marathi PDF export, Dashboard/Reports | **NOT TESTED (Runtime)** | Build/TS checks **PASSED**; manual/Playwright runtime smoke test against local app untouched by Phase 4 prep. |
