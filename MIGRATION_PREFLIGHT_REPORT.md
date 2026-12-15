# Migration Preflight Report — Phase 4 Preparation

**Target Sequence:** `01 → 02 → 05 → 06 → 07`  
**Preserved Historical Drafts (Do NOT Execute):** `03_phase3_ledger_and_member_alignment.sql`, `04_phase3_rpc_rls_and_bootstrap.sql`  
**Target Staging Project:** `project-staging` (`huxatfgikzdqptxpxbal`)

---

## 1. Status Summary

| Category | Status | Summary |
| :--- | :--- | :--- |
| Migration Integrity & Checksum Preservation (`01`–`07`) | **PASSED** | All 7 files unchanged; SHA-256 checksums match verified Phase 3.5 baseline. |
| Static SQL Syntax & Lexer Balance (`01`, `02`, `05`, `06`, `07`) | **PASSED** | Balanced `$$` dollar quotes, `0` unbalanced parentheses/quotes across all 5 active files. |
| Dependency Order & Destructive SQL Audit | **PASSED** | `0` `DROP TABLE`, `0` `TRUNCATE`, `0` destructive historical DML; `36` active functions, `0` stale overloads. |
| Live PostgreSQL Execution & Catalog Preflight | **BLOCKED** | Blocked pending authorized Phase 4 execution approval, DB credentials, and CLI/SQL Editor run. |
| Clean-Install / Legacy-Upgrade / Rerun Runtime Tests | **NOT TESTED** | Intentionally unexecuted per strict preparation-only rules. |
| Static Check Failures | **NONE (0 FAILED)** | Zero static defects detected. |

---

## 2. Preserved Migration SHA-256 Checksums

```text
01_initial_schema.sql                              lines=135   sha256=cebca353edc211e3d0a067b46f678bedd38466f536c0dec48f2f1adf67fa3c08
02_security_hardening.sql                          lines=1013  sha256=6090812ffb52f0334c2d56527b8d1bc8b71b583df45993b365617f2fb24d3188
03_phase3_ledger_and_member_alignment.sql          lines=269   sha256=957b641ae90edc573cf1a79189417232033b35c3ad7c1dd796fbcb1cfe70315e  (UNTOUCHED DRAFT)
04_phase3_rpc_rls_and_bootstrap.sql                lines=2039  sha256=dc9ec78f76273208cff92592c11b682a5a5f7d665c97193790218a2a8ff4c589  (UNTOUCHED DRAFT)
05_phase3_1_preflight_and_ledger_alignment.sql     lines=1982  sha256=736971db9f4f983c30d93784118fedb1490906112fe60ea736ae501795b2dea5
06_phase3_1_rpc_rls_and_security_corrections.sql   lines=2463  sha256=f3f21ea4a4b38235b3444f95b4c4e0e447d35618045de9a5db608e3f39e6c61f
07_phase3_2_workflow_and_integrity_fixes.sql       lines=1454  sha256=84a2e0e2eabf1cf980589acdad6a24002b9332ad6bb90119b1a6d65eaa885e5d
```

---

## 3. Ordered Per-Migration Inspection (`01 → 02 → 05 → 06 → 07`)

| Order | File | Dependencies & Syntax | Schema, Constraints, Triggers & Functions | RLS & Permissions | Destructive Ops & Rollback Considerations |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `01_initial_schema.sql` | Requires `auth.users`, `pgcrypto`/`gen_random_uuid()`, `citext` creation privilege. **Note:** No `BEGIN`/`COMMIT` wrapper in file; execute inside a single transaction or on a fresh staging DB. | Creates 8 core tables (`mandals`, `profiles`, `mandal_members`, `programs`, `transactions`, `receipt_counters`, `mandal_invitations`, `monthly_archives`) and 3 lookup indexes; leaves `generate_receipt_number` commented out. | Enables RLS on all 8 tables; policies deferred to `02`/`06`. | Zero `DROP`/`TRUNCATE`. If `01` fails partway without a manual transaction wrapper, drop/reset the scratch staging schema or restore pre-migration backup. |
| **2** | `02_security_hardening.sql` | Requires `01`. Wrapped in `BEGIN; ... COMMIT;`. | Sets `receipt_required` default `false`; adds `admin_audit_log` & `admin_approvals`; creates `is_member`, `is_admin`, `generate_receipt_number`, `create_mandal_transaction` (10-arg), `enforce_created_by`, `protect_transaction_immutable_fields`, invite & dual-admin RPCs (all `SET search_path = ''`). | Enables RLS on audit/approval tables; revokes `mandal_invitations` & `transactions` direct `INSERT`; sets initial RLS policies (including conditional `realtime.messages`). | Zero `DROP TABLE`/`TRUNCATE`. Uses `DROP TRIGGER IF EXISTS` / `DROP POLICY IF EXISTS` before recreating. Full automatic rollback on error via `BEGIN; ... COMMIT;`. |
| **3** | `05_phase3_1_preflight_and_ledger_alignment.sql` | Requires `01` & `02` (idempotent if `03` ran). Wrapped in `BEGIN; ... COMMIT;`. | **2.0** validates all 10 base tables/cols/PKs. **2.1–2.4** preflights duplicate programs, blank/`REC-` bigint overflow/duplicate receipts, duplicate active email invites, duplicate `token_hash`, invalid `tx_type`, and notices legacy `NULL tx_type`/blank `cancel_reason`/invalid `program_id`. **2.5** semantically probes constraints 1–10 & indexes 1–6. Adds `mandals` capacity (2–5), `mandal_members` soft-deactivation, `programs` composite key, `transactions` alignment (`tx_type` stays nullable if `NULL` rows exist), `mandal_settings`, `mandal_directory_members`, `monthly_archives` checksums, `prevent_audit_log_mutation()`, and **Section 10** post-DDL checks across all 12 tables & 35 FKs. | Enables RLS on all 12 tables; attaches `trg_admin_audit_log_immutable` (`BEFORE UPDATE OR DELETE`). | Zero `DROP TABLE`/`TRUNCATE`/guessing. **Section 7** strictly drops ONLY the exact non-deferrable `(mandal_id, email)` `UNIQUE` constraint/index from `01` (excluding `uq_mandal_invitations_token_hash`, failing closed on unexpected variants) to create partial `uq_mandal_invitations_active_email`. Atomic rollback on any preflight or post-DDL failure. |
| **4** | `06_phase3_1_rpc_rls_and_security_corrections.sql` | Requires `05` (idempotent if `04` ran). Wrapped in `BEGIN; ... COMMIT;`. | Replaces probing helpers with `is_current_member`/`is_current_admin` and non-probing `is_member`/`is_admin`; drops legacy 10-arg `create_mandal_transaction` and 7-col `get_admin_invitations`; creates hardened 16-arg `create_mandal_transaction`, `bootstrap_mandal`, `submit_expense_for_approval`, `review_expense_transaction`, `edit_mandal_transaction` (with full before/after JSON diff), `cancel_mandal_transaction`, legacy reconciliation RPCs, settings/archive RPCs, and legacy-aware `get_mandal_financial_summary`. | Resets ALL table grants on all 12 tables (`REVOKE ALL ... FROM PUBLIC, anon, authenticated`) + applies least-privilege `GRANT`s and exact RLS policies across all 12 tables and `realtime.messages`; revokes RPC `EXECUTE` from `PUBLIC, anon` and grants to `authenticated`. | Zero `DROP TABLE`/`TRUNCATE`. Drops superseded `02` function signatures and legacy permissive policies (`mandals_update`, `mandal_members_*`, `transactions_insert/update`, `monthly_archives_insert`). Atomic rollback on error. |
| **5** | `07_phase3_2_workflow_and_integrity_fixes.sql` | Requires `06`. Wrapped in `BEGIN; ... COMMIT;`. | Adds `get_legacy_remediation_queue` & `remediate_legacy_transaction`; upgrades `get_legacy_reconciliation_status` & `classify_legacy_transaction` (explicit `NULL tx_type` check + GUC reset); blocks `PENDING` expense editing in `edit_mandal_transaction`; blocks submitter/modifier review in `review_expense_transaction`; blocks active-member re-invite + adds `uq_mandal_invitations_token_hash` (with duplicate preflight); semantically upgrades `admin_approvals` status CHECK to allow `WITHDRAWN` (`withdraw_admin_approval`) while preserving `admin_approvals_action_type_check` & `chk_diff_approver`; replaces `protect_scoped_ownership_immutable` triggers with `SECURITY INVOKER` `enforce_scoped_actor_attribution()`. | Upgrades `realtime.messages` policies with `to_regprocedure('realtime.topic()') IS NOT NULL` and canonical UUID regex; re-enforces `REVOKE EXECUTE ... FROM PUBLIC, anon` + `GRANT EXECUTE ... TO authenticated` across all 31 non-trigger RPCs (`5` trigger functions remain ungranted). | Zero `DROP TABLE`/`TRUNCATE`. Drops superseded `trg_*_protect_ownership` triggers (leaving `protect_scoped_ownership_immutable()` unattached and harmless) and single-column `admin_approvals` status CHECK before adding `chk_admin_approvals_status`. Atomic rollback on error. |

---

## 4. Rollback Plan & Execution Readiness
- **Rollback Strategy:** Each of `02`, `05`, `06`, `07` is transactional (`BEGIN; ... COMMIT;`). On clean staging, wrap `01` in `BEGIN; ... COMMIT;` if running via `psql`, or restore the verified pre-migration snapshot (`STAGING_BACKUP_REPORT.md`) if any post-migration test fails.
- **Preflight Gate:** Ready for staging execution **only after** `STAGING_BACKUP_REPORT.md` confirms a verified, restorable pre-migration staging backup and explicit user approval is given.
