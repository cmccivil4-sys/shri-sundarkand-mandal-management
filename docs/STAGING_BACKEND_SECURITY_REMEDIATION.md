# Staging Backend Security Remediation

Date: 2026-12-24  
Target branch: `staging`  
Scope: Staging-only repository changes. No Production database or configuration changes.

## Verified Staging findings

- Public-schema tables were found with RLS enabled. No public table was found with RLS disabled in the audit.
- Four tables have RLS enabled and intentionally have no client policies:
  - `admin_security_pin_events`
  - `admin_security_pins`
  - `bhajan_library_upload_sessions`
  - `birthday_notification_sms_webhook_tokens`
- Catalog privilege checks confirmed that `anon` and `authenticated` have no direct SELECT/INSERT/UPDATE/DELETE privileges on those four tables. The two PIN tables are accessed through narrowly scoped database routines; upload-session and SMS webhook-token tables are service-role-only.
- The security advisor reports 55 `SECURITY DEFINER` routines callable by `authenticated`. This is not, by itself, evidence that the functions are unsafe: the application uses these RPCs for account management, bookings, financial operations, PIN checks and dashboard data.
- All 55 callable routines were found configured with an empty function `search_path` (`SET search_path = ''`), so object references must be schema-qualified. A catalog/body scan found caller-identity checks and/or role-helper checks in the exposed RPC definitions. Full Admin, Co-Admin and User runtime authorization tests remain outstanding; this PR does not claim those tests are complete. Trigger-only and service-role-only helpers are not granted to `authenticated`.
- The Staging security advisor still reports leaked-password protection disabled.
- `citext` remains installed in `public`. Moving it requires a dependency-aware migration because it is used by database types and RPC signatures; this PR intentionally does not move it.
- Staging branch protection is reported as disabled. The connected GitHub integration could not read the branch-protection administration endpoint, so this PR does not attempt to change repository settings.

## Changes in this PR

1. Adds `20261224210000_staging_security_privilege_baseline.sql`, which explicitly revokes all direct table privileges from `PUBLIC`, `anon` and `authenticated` on the four intentionally policy-less private tables. It does not grant broader access or modify table data.
2. Adds comments to those tables documenting the intended service-only / database-routine access model.
3. Removes the cancelled Google Drive OAuth-state table recreation from the pending Path Booking notification migration.
4. Removes the pending Google Drive OAuth redirect-column migration. Google Drive integration remains out of scope.

## Intentionally not changed

- No Production project, data, Auth settings, or database objects.
- No broad revocation of the 55 application RPCs: doing so would break legitimate app workflows. The advisor warning should be treated as a review list, not a blanket-revoke instruction.
- No change to `citext` schema until all dependent columns, functions and migration history can be moved safely.
- No leaked-password setting change: this is a Supabase Auth dashboard setting, not a SQL migration. Enable it in Staging Auth settings after confirming the current sign-in policy and user impact.
- No GitHub branch-protection change: requires repository administration permission unavailable to the current integration.

## Deployment and verification notes

- This PR targets `staging` only and does not apply its migration automatically.
- Apply the new privilege-baseline migration only after the pending Staging migration sequence has been reconciled and reviewed. Do not run it directly against Production.
- After the migration, rerun Supabase security advisors and verify the four tables still deny direct client access while service-role workflows continue to work.
- Keep the 55 SECURITY DEFINER advisor findings documented until the app-facing RPCs can be tested with the actual Admin, Co-Admin and User roles. Do not suppress the warning by disabling SECURITY DEFINER or removing required RPC grants.
- Run the database migration workflow and frontend Staging CI for this PR before merging.
