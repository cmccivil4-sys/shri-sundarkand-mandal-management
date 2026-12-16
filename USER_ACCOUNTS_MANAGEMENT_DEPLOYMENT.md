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
- supabase/migrations/15_user_accounts_management.sql
- supabase/functions/manage-user-accounts/index.ts

## Deployment — NOT executed by this change

1. Take and verify a restorable Supabase backup before any database change.
2. Apply supabase/migrations/15_user_accounts_management.sql to the staging project only after the backup and migration review are complete.
3. Deploy the Edge Function to staging:
   supabase functions deploy manage-user-accounts --project-ref STAGING_PROJECT_REF
4. Confirm the Edge Function environment contains SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY. Never add the Service Role Key to any VITE_ variable or frontend file.
5. Run npm ci, npm run lint, and npm run build in the project environment.
6. Complete the staging verification checklist below before considering production.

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

No Supabase migration was executed, no Edge Function was deployed, no Auth account was deleted, and no Production database was modified while preparing this GitHub branch.
