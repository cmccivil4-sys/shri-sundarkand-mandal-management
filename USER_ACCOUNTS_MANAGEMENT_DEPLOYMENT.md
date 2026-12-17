# User Accounts Management — Deployment & Verification

## What changed

- Adds a User Accounts panel inside सभासद व्यवस्थापन.
- Lists registered Supabase Auth accounts, including accounts not yet linked to the Mandal, with name, email, user ID, signup date, designation, account status, and email-verification status.
- Adds the sub_admin application role. Admin and Sub-Admin can manage account designations.
- Keeps mandal_directory_members / Cloud Member Directory separate. Assigning the member role creates or updates only the login-access row in mandal_members; it does not create a directory entry.
- Uses an Edge Function for Auth user listing and permanent Auth account deletion. The Service Role Key is read only from the Supabase Edge Function environment.
- Role changes and removals are recorded in admin_audit_log.
- The last active Admin cannot be demoted or deleted. Users cannot change or remove their own account.
- The Auth account list refreshes automatically every 30 seconds and has a manual Refresh action.

## Files

- src/components/UserAccountsPanel.tsx
- src/services/cloudUserAccountService.ts
- src/pages/Members.tsx
- src/services/supabaseLedgerService.ts
- src/hooks/useMandalRole.ts
- src/services/cloudMembershipService.ts
- src/services/cloudProfileService.ts
- src/components/layout/Sidebar.tsx
- src/App.tsx
- supabase/migrations/14_user_accounts_management.sql
- supabase/functions/manage-user-accounts/index.ts

## Deployment status — staging deployment completed (17 Dec 2026)

1. The staging target is Supabase project ref huxatfgikzdqptxpxbal. Migration 14_user_accounts_management was applied successfully.
2. The manage-user-accounts Edge Function was deployed successfully and is ACTIVE (version 1) with JWT verification enabled.
3. The Vercel preview deployment for branch feature/user-accounts-management reached READY. The preview is configured to use the staging Supabase URL and publishable key only; no service-role key is exposed to the frontend.
4. Production Supabase was not modified.
5. A full interactive browser QA run and the repository's local npm ci / lint commands have not yet been completed. Treat the checklist below as pending until those user-flow tests pass.
6. Before production rollout, take and verify a restorable production backup, review the migration against production schema, deploy the Edge Function to the production Supabase project, and configure the production frontend environment separately.

This feature deliberately fails closed for global Auth-user listing unless exactly one Mandal exists in the Supabase project. The current application bootstrap enforces a single-Mandal deployment. If the application is changed to support multiple Mandals, replace this global listing with an explicitly scoped account-registration model before enabling it.

## Staging verification checklist

- A new signup appears in User Accounts without creating a Cloud Member Directory record.
- Unverified signup accounts appear with the verification-pending label.
- Admin can assign User, Member, Sub-Admin, and Admin.
- Sub-Admin can perform the same account-management actions.
- A Member role assignment creates/updates only mandal_members; no directory record is created.
- A User role assignment removes the Mandal access row but preserves the Supabase Auth account.
- A role change is audited and takes effect in the database immediately.
- Admin/Sub-Admin cannot change their own role or delete their own account.
- The last active Admin cannot be demoted or deleted.
- Removing a different account deletes the Supabase Auth user through the Edge Function and preserves historical transactions (their created_by reference is configured with ON DELETE SET NULL).
- Audit events remain append-only; deletion attempts and outcomes are separate audit entries.
- Existing Factory Reset, PIN verification, directory CRUD, backup/restore, income and expense workflows still work.

## Safety status

Staging migration and Edge Function deployment completed on 17 Dec 2026. The Vercel staging preview is READY. No production database was modified and no Auth account was deleted during deployment. Interactive role-change, signup, and account-removal flows remain unverified pending live Admin/Sub-Admin testing.
