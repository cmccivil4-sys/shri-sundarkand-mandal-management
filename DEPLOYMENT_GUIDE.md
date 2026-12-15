# Deployment guide — Shri Sundarkand Mandal Hisab Vyavasthapan

## Current deployment policy

- Deploy only from `main` after the cloud integration pull request is reviewed and merged.
- Use the dedicated Supabase staging project for all pre-production tests.
- Do not point the staging build at the production Supabase project.
- Never place a Supabase `service_role` key, database password, or personal access token in Vite variables, source files, or browser hosting settings.
- The browser app uses the public Supabase publishable/anon key. Database RLS and guarded RPC functions must enforce authorization.

## Hosting configuration

The repository includes both `vercel.json` and `netlify.toml` for React Router SPA fallback and baseline browser security headers. Choose one hosting provider; do not configure both for the same deployment.

### Vercel

- Import this GitHub repository into Vercel.
- Framework preset: Vite.
- Build command: `npm run build`.
- Output directory: `dist`.
- Install command: `npm install`.
- Production branch: `main`.

### Netlify

- Import this GitHub repository into Netlify.
- Build command: `npm run build`.
- Publish directory: `dist`.
- Production branch: `main`.
- The repository's `netlify.toml` contains the SPA fallback.

## Required browser environment variables

Set these in the hosting provider's environment-variable settings for the relevant environment:

- `VITE_SUPABASE_URL`: URL of the matching Supabase project.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: that project's publishable key (or legacy anon key).

For staging, use only the staging project values. For production, use only the production project values after the production database migrations and security review are complete. These values are embedded in the browser bundle by Vite; never use a secret/service-role key here.

## Supabase Auth configuration

For each environment, configure:

- Site URL to the deployed app's canonical HTTPS origin.
- Redirect URL allowlist to the exact deployed origin and any required auth callback paths.
- Email provider enabled and sender/delivery configuration verified.
- Email confirmation policy decided and tested.
- Password and rate-limit settings reviewed.
- Invitation acceptance tested with the invited email address.

Keep localhost redirect URLs for local development only where needed. Add staging and production domains separately.

## Staging release gate

Before deploying a staging build, ensure the reviewed PR is merged and all CI checks are green. Apply pending migrations to staging in order, verify migration history, and run the database security advisors. Then test with separate administrator and member accounts:

1. Sign in, sign out, session refresh, and email confirmation.
2. First administrator Mandal bootstrap; prevent an unrelated user from creating a second Mandal.
3. Invitation creation, acceptance, expiration, revocation, and email mismatch handling.
4. Admin income creation (auto-approved); member expense submission (pending); admin approve/reject.
5. Edit/cancel permissions, audit trail, and cross-Mandal access denial.
6. Dashboard, month/year reports, approved totals, rejected/pending visibility, and program filters.
7. Excel/PDF exports and Marathi font rendering.
8. Cloud backup export, checksum verification, and secure storage of downloaded backup files.
9. Mobile/tablet/desktop layout, direct route refresh, and browser console/network errors.

Do not use real financial records for initial tests. Use disposable staging test records and remove them only through reviewed, auditable operations.

## Production release gate

Production deployment is not approved merely because lint/build passes. Before production:

- Complete staging tests above and obtain sign-off from the Mandal administrator.
- Review and apply the complete migration sequence to production in a planned maintenance window.
- Confirm a recoverable database backup/PITR plan appropriate to the Supabase plan.
- Confirm production auth URLs, email delivery, RLS, RPC grants, and security advisor findings.
- Configure production hosting environment variables and deploy the tested commit from `main`.
- Verify login, ledger operations, reports, exports, and audit trail after release.
- Keep a rollback plan for the frontend build and database migration recovery.

## Known limitations to resolve before production sign-off

- Cloud backup currently exports JSON; it does not restore legacy LocalStorage/ZIP backups or import arbitrary JSON into Supabase.
- Historical archive migration/import and reconciliation require a separate verified workflow.
- Browser end-to-end tests with real authenticated staging administrator/member accounts remain a required manual gate.
- The staging database must receive the new admin member-access RPC migration before the related access list is usable.
