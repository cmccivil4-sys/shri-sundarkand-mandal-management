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
- src/utils/userAccounts.ts
- src/pages/Members.tsx
- src/pages/Settings.tsx
- src/components/auth/AuthGate.tsx
- src/components/settings/ProfileSettingsSection.tsx
- src/services/cloudReportingService.ts
- src/services/supabaseLedgerService.ts
- src/hooks/useMandalRole.ts
- src/services/cloudMembershipService.ts
- src/services/cloudProfileService.ts
- src/services/adminSecurityPinService.ts
- src/components/layout/Sidebar.tsx
- src/App.tsx
- tests/userAccounts.test.ts
- supabase/migrations/14_user_accounts_management.sql
- supabase/migrations/15_user_accounts_service_role_permissions.sql
- supabase/migrations/16_user_accounts_hardening.sql
- supabase/functions/manage-user-accounts/index.ts

## Deployment status — staging deployment & follow-up hardening (17 Dec 2026)

1. The staging target is Supabase project ref huxatfgikzdqptxpxbal. Migrations 14_user_accounts_management and 15_user_accounts_service_role_permissions were previously applied on staging. Migration 15 grants the Edge Function's service_role the minimum required table privileges (SELECT on mandal_members, mandals, profiles; INSERT on admin_audit_log).
2. **Pending manual Staging update (added in workspace hardening pass):** Apply `supabase/migrations/16_user_accounts_hardening.sql` to staging (sets `mandal_backup_runs.created_by` FK to `ON DELETE SET NULL`, clears stale deactivation fields on reactivation, and withdraws pending admin approvals when demoting to `'user'`) and redeploy the updated `supabase/functions/manage-user-accounts/index.ts` (adds strict UUID validation and allowlist/reflected CORS headers) with JWT verification enabled.
3. The Vercel preview deployment for branch feature/user-accounts-management reached READY. The preview is configured to use the staging Supabase URL and publishable key only; no service-role key is exposed to the frontend.
4. Production Supabase was not modified.
5. The initial live preview test exposed a 500 from manage-user-accounts: PostgreSQL reported SQLSTATE 42501, permission denied for public.mandal_members. Migration 15 was applied on staging and all four required service_role table privileges were verified true. After migration 15, the existing preview automatically refreshed successfully: manage-user-accounts returned HTTP 200 and the panel displayed 2 active Auth accounts. Live Staging role changes, account deletion (including accounts with backup manifests), and new-signup flows remain to be verified against Staging after applying migration 16 and redeploying the Edge Function.
6. Before production rollout, take and verify a restorable production backup, review migrations 14–16 against production schema, deploy the Edge Function to the production Supabase project, and configure the production frontend environment separately.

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

Staging migrations 14 and 15 and Edge Function deployment completed on 17 Dec 2026. The Vercel staging preview is READY. The initial account-list permission error was traced to missing service_role table grants and the grants are now verified. No production database was modified and no Auth account was deleted during deployment. The account-list flow is verified live (2 accounts displayed). Interactive role-change, signup, and account-removal flows remain unverified pending live Admin/Sub-Admin testing.
