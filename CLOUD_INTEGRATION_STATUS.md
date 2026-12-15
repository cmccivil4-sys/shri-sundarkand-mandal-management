# Supabase Cloud Integration Status

Project: Shri Sundarkand Mandal Hisab Vyavasthapan  
Target: Supabase staging only  
Working branch: `feature/supabase-cloud-integration`

## Completed in this branch
- Added Supabase email/password sign-in, registration, and first-Mandal bootstrap gate component (`src/components/auth/AuthGate.tsx`). It is intentionally not mounted in `App.tsx` yet.
- Migrated Income and Expenses forms and lists to Supabase through typed RPC workflows. Income creation is admin-only; administrator-created expenses are automatically approved; member-submitted expenses are pending approval; admins can review, edit eligible approved transactions, and cancel with a reason. Expense review uses the database's exact `APPROVED` / `REJECTED` decision values.
- Added a shared Supabase-backed ledger table with filtering, sorting, approval status, and role-aware actions.
- Expanded `src/services/supabaseLedgerService.ts` with active membership role lookup, row mapping, create, submit, edit, review, cancel, and list operations.
- Migrated the Members directory screen to Supabase `mandal_directory_members` with RLS-scoped list, insert, update and active/inactive status changes.
- Migrated Programs CRUD to Supabase `programs`.
- Migrated Settings read/save to `mandal_settings` and the guarded `upsert_mandal_settings` RPC.
- Removed the legacy local-storage export action from the cloud member directory screen.
- Added CI validation workflow: `.github/workflows/validate-cloud-integration.yml`.

## Validation
- Latest code validation run for commit `e21d721e1d5fde2b516835f872e5d01f070160e7`: **passed**.
- `npm run lint`: passed.
- `npm run build`: passed.
- [GitHub Actions validation run](https://github.com/cmccivil4-sys/shri-sundarkand-mandal-management/actions/runs/49503878534).
- Staging database: 12 public tables, all 12 RLS-enabled, 22 policies; no Mandal, profile, membership or transaction data yet.
- The current creator/admin identity in the local app has not been proven to be an authenticated administrator membership in Supabase.

## Staging database security work
- Migration 08 was committed and applied to staging. It revokes direct EXECUTE from PUBLIC, anon and authenticated for trigger/event-trigger helper functions.
- Verification confirms anon and authenticated cannot directly execute those helpers; the existing table triggers and event trigger remain registered.
- Security advisor no longer reports anon-executable SECURITY DEFINER functions. Remaining warnings include authenticated-executable SECURITY DEFINER RPCs (31 findings) and the `citext` extension in public. The authenticated RPCs need function-by-function authorization review; do not blanket-revoke them because the application calls protected RPCs.
- Realtime policy DDL remains intentionally omitted because `realtime.messages` is Supabase-managed and the project migration role cannot alter it.
- Performance advisor reports unindexed foreign keys and RLS init-plan recommendations; these are recorded for a separate reviewed optimization migration.

## Not ready to merge or deploy
The dashboard, reports, archive/backup, and some other services still depend on browser localStorage. Authentication is not mounted in the main app, so the migrated Income/Expenses screens require the future auth integration before end-to-end browser use. The authentication gate is not mounted, and the financial screens have not been migrated to cloud operations. Do not merge this branch or describe the application as cloud-ready.

## Next required work
1. Migrate transaction creation, editing, approval, cancellation, list views and dashboard/report calculations to Supabase; preserve admin auto-approval and member expense pending approval.
2. Migrate archive/backup and data-management flows; ensure exports read cloud data only.
3. Finish auth and membership routing, then verify the creator's first-admin bootstrap on staging using the normal sign-up/sign-in UI.
4. Test administrator and member permissions, expense approval lifecycle, multi-session consistency, and realtime behavior.
5. Resolve or document remaining advisor findings and perform full browser acceptance tests.
6. Only then review and merge the feature branch. Production remains untouched.
