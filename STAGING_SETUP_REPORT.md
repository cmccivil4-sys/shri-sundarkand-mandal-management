# Staging Setup Report — Phase 4 Preparation

**Project:** Shri Sundarkand Mandal Management App  
**Staging Project Name:** `project-staging`  
**Staging Project Ref:** `huxatfgikzdqptxpxbal`  
**Staging Project URL:** `https://huxatfgikzdqptxpxbal.supabase.co`  
**Date:** 2026-12-13

---

## 1. Status Summary

| Check | Status | Notes |
| :--- | :--- | :--- |
| Staging URL & Project Ref Identification | **PASSED** | `project-staging` (`huxatfgikzdqptxpxbal`) confirmed non-production. |
| `.gitignore` Protection for `.env.local` | **PASSED** | `.gitignore` rules `.env*` and `!.env.example` exclude `.env.local`. |
| `.env.local` Creation | **PASSED** | Created with `VITE_SUPABASE_URL` set and `VITE_SUPABASE_PUBLISHABLE_KEY=` left blank (no secret/key present in container env). |
| Frontend Env Var & Client Initialization | **PASSED** | `src/lib/supabase.ts` reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, returning `null` safely when key is blank. |
| Staging HTTPS & TCP Network Reachability | **PASSED** | DNS, TLS `443`, `/auth/v1/health`, `/rest/v1/`, and DB port `5432` are reachable from this environment. |
| TypeScript & Vite Production Build | **PASSED** | `npx tsc --noEmit` (`exit 0`) and `vite build` succeeded; Phase 2 local app untouched. |
| Publishable Key (`sb_publishable_...`) Population | **BLOCKED** | Not present in container environment; awaiting secure local entry by operator into `.env.local`. |
| Authenticated REST / Auth / CLI Connection | **BLOCKED** | Blocked by missing publishable key (for client SDK), missing `supabase`/`psql` CLI, and preparation-only restriction. |
| Frontend Supabase Auth & CRUD Integration | **NOT TESTED** | Frontend `src/services/*` and `src/pages/*` currently use `localStorage`/`IndexedDB` only; no caller imports `supabase` yet (planned post-staging). |
| RLS & Policy Disabling | **PASSED (Policy)** | Zero RLS disabling performed or planned. |

---

## 2. Application & Supabase Integration Inspection

### 2.1 Existing Project Structure
- **Frontend (`src/`):** `App.tsx`, `lib/supabase.ts`, `pages/` (`Dashboard`, `Income`, `Expenses`, `Programs`, `Members`, `Reports`, `Backup`, `Settings`, `DeleteAllData`), `services/` (`storage.ts`, `transactionService.ts`, `programService.ts`, `memberService.ts`, `settingsService.ts`, `archiveService.ts`, `backupService.ts`, `exportService.ts`, `calculationService.ts`, `clearDataService.ts`), `components/`, `types/`, `utils/`.
- **Migrations (`supabase/migrations/`):** `01`–`07` present; active sequence `01 → 02 → 05 → 06 → 07` (`03` and `04` preserved untouched as historical drafts).
- **Guides & Reports:** `STAGING_SETUP_GUIDE.md` and `PHASE3_2`–`PHASE3_5` reports present and consistent.

### 2.2 Supabase Client & Auth Configuration (`src/lib/supabase.ts`)
```ts
const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
```
- **Env Variable Names:** Matches Vite (`VITE_*`) and the new Supabase `sb_publishable_...` key convention. No `service_role`, DB password, or secret key is referenced or exposed in `VITE_*`.
- **Fallback Behavior:** Because `VITE_SUPABASE_PUBLISHABLE_KEY=` is blank in `.env.local`, `supabase` evaluates to `null` and logs `[AI Studio] Supabase env vars not configured — running with local storage.`, preserving 100% of Phase 2 functionality.
- **Auth & Database Wiring Gap (Expected for Phase 4):** `grep` across `src/` confirms only `src/lib/supabase.ts` references `supabase`. Frontend authentication flows (`supabase.auth`), Mandal bootstrap/invitation UI, and Supabase RPC calls are not yet wired into `src/services/*`.

### 2.3 Row Level Security & Policy Alignment (`06` & `07`)
- All 12 `public` tables have RLS enabled (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) and least-privilege grants:
  - **Intentional RPC-only write tables** (`SELECT` only to `authenticated`; zero direct `INSERT`/`UPDATE`/`DELETE` policies): `mandals`, `mandal_members`, `transactions`, `receipt_counters`, `monthly_archives`, `admin_audit_log`, `admin_approvals`, `mandal_settings`.
  - **Zero direct access table:** `mandal_invitations` (`mandal_invitations_deny_all` + zero grants; reads via `get_admin_invitations()`).
  - **Direct client DML tables (RLS-gated):** `profiles` (`SELECT`/`INSERT`/`UPDATE` self), `programs` (`SELECT` active members; admin `INSERT`/`UPDATE`/`DELETE` with `enforce_scoped_actor_attribution()`), `mandal_directory_members` (`SELECT` active members; admin `INSERT`/`UPDATE`; `DELETE` blocked in favor of soft deactivation).
- **Important Note (Not a Defect — Intentional Design):** Missing `INSERT`/`UPDATE`/`DELETE` policies on `transactions`, `mandal_invitations`, etc. are intentional security hardening. Future frontend integration must invoke the corresponding `SECURITY DEFINER` RPCs (`create_mandal_transaction`, `submit_expense_for_approval`, `edit_mandal_transaction`, `cancel_mandal_transaction`, `invite_member_to_mandal`, etc.) rather than direct table writes or disabling RLS.

---

## 3. Command Outputs & Verification Evidence

```text
gitignore rules for .env*: ['.env*', '!.env.example']
.env.local exists: True
.env.local contents:
VITE_SUPABASE_URL=https://huxatfgikzdqptxpxbal.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=

VITE_SUPABASE_PUBLISHABLE_KEY in process env: NOT_SET
HTTP https://huxatfgikzdqptxpxbal.supabase.co/auth/v1/health -> status=401, body='{"message":"No API key found in request","hint":"No `apikey` request header or url param was found."}'
HTTP https://huxatfgikzdqptxpxbal.supabase.co/rest/v1/ -> status=401, body='{"message":"No API key found in request","hint":"No `apikey` request header or url param was found."}'
DNS huxatfgikzdqptxpxbal.supabase.co:443 -> ['104.18.38.10', '172.64.149.246']
TCP huxatfgikzdqptxpxbal.supabase.co:443 -> REACHABLE
DNS db.huxatfgikzdqptxpxbal.supabase.co:5432 -> ['2406:da14:1d62:b401:f7d2:fe11:22c1:4915']
TCP db.huxatfgikzdqptxpxbal.supabase.co:5432 -> REACHABLE

npx tsc --noEmit -> exit=0
compile_applet (vite build) -> Build succeeded - the applet is compiled
```

---

## 4. Exact Operator Actions Required Next
1. Populate `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...` inside gitignored `.env.local` on your local/authorized environment (never commit or share secret keys).
2. Confirm **Auth → Providers → Email** with **Confirm email** ON in the `project-staging` Supabase Dashboard.
3. Capture and verify a pre-migration backup per `STAGING_BACKUP_REPORT.md` before authorizing Phase 4 SQL execution.
