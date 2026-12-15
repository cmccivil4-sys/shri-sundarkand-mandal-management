# Supabase Cloud Integration Status

Branch: `feature/supabase-cloud-integration`

## Completed groundwork
- Added an email/password Supabase authentication gate component.
- Added a typed Supabase ledger service that calls the database RPCs for administrator transactions, member expense submissions, expense review, and cancellation.
- Preserved the current application entry point so the existing localStorage-based screens are not accidentally presented as cloud-backed.

## Important limitation
The existing screens and most domain services still read/write browser localStorage. They have not yet been migrated to asynchronous Supabase operations. Do not merge this branch or describe the app as cloud-ready until all pages, forms, tables, reports, archive/backup flows, and settings have been migrated and tested against staging.

## Creator/admin bootstrap
The current staging database has zero rows in `mandals`, `profiles`, and `mandal_members`. The first verified account that runs `bootstrap_mandal` becomes the initial administrator. The local creator/admin status is not proof of a backend administrator membership.

## Required remaining work
1. Confirm verified account sign-in and first-admin bootstrap on staging.
2. Migrate programs, members/directory, transactions, reports, archives, and settings from localStorage to Supabase.
3. Ensure all list/edit/cancel/approval actions use authenticated database RPCs.
4. Add integration tests for administrator and member permissions and the approval lifecycle.
5. Configure Realtime authorization using a supported Supabase-managed mechanism.
6. Run typecheck, production build, and browser tests before merging.
