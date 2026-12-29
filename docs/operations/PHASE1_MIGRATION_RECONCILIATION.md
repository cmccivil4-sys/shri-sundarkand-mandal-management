# Phase 1 — Supabase migration reconciliation and safe integration plan

Audit date: 2026-12-29  
Repository: `cmccivil4-sys/shri-sundarkand-mandal-management`  
Audit base: `main` at `b96cb0315555aa21b16ee12c6b422b1caf13306c`

## Scope and safety

This is a read-only reconciliation report. Only read-only SELECT/catalog queries were executed against both Supabase projects. No DDL/DML, migration apply/repair/reset, migration-history edit, data/schema write, or application pull-request merge was performed.

Projects inspected:
- Production: `xhvjjkhfpghsszxddoli`
- Staging: `huxatfgikzdqptxpxbal`

## Verified repository and database inventory

| Source | Count |
|---|---:|
| SQL migration files on `main` | 55 |
| SQL migration files on `staging` | 35 |
| Same filename on both branches | 11 |
| Same-name files with identical Git blob SHA | 11 |
| Main-only migration files | 44 |
| Staging-only migration files | 24 |
| Applied migration records in Production | 48 |
| Applied migration records in Staging | 73 |

The 11 common migration files have identical Git blob SHAs. This proves the checked-in file contents match between branches for those files only; it does not prove that the SQL currently applied in either database is identical.

The 16 un-timestamped legacy SQL files on `main` are baseline/legacy scripts. Do not feed these to a normal forward migration run merely because they are present in the folder.

## Applied migration history observations

### Production
- 48 applied migration records.
- The initial baseline and several historical migrations were recorded under environment-specific names and timestamps.
- Several applied records have no exact current filename/name match, including historical production path-booking setup and role/security scripts.
- A simple timestamp comparison is not a reliable way to decide what SQL is safe to apply.

### Staging
- 73 applied migration records.
- Staging has two applied records named `member_dashboard_financial_privacy` at versions `20261228065145` and `20261228090201`. These are two distinct history entries, not a duplicated version identifier.
- Several older V2 migrations in the applied history do not have a corresponding file in the current staging branch folder.
- Some applied records map to renamed or re-timestamped SQL files; a name-only mapping is not proof of SQL equivalence.

### Shared themes and mismatches requiring content-level review
- Baseline security and ledger setup.
- User account hardening, Admin PIN and cancellation authorization.
- Dashboard/member financial privacy.
- Path booking schema, calendar rules, events, direct-time requests and review wording.
- Bhajan storage/reader, birthday and notification support.
- Legacy Google Drive/OAuth scaffolding (the product decision is to keep Google Drive integration cancelled).

## Branch divergence

GitHub comparison for `main...staging` reports:
- 55 commits ahead on staging.
- 188 commits behind main (staging does not contain 188 commits present in main).
- Status: `diverged`.

Do not merge PR #95 (staging -> main) as a bulk synchronization. It is a large divergent branch integration and must be decomposed into reviewed, feature-scoped changes.

## Relevant pull requests at audit time

| PR | State | Base <- head | Audit note |
|---|---|---|---|
| #95 | Draft | main <- staging | Large divergent sync; not safe to merge wholesale |
| #120 | Draft | staging <- integration/main-v2-path-booking | GitHub reports dirty/conflicting merge state; 233 files changed |
| #122 | Open | staging <- staging-production-dashboard-phase2 | Mergeable reported clean, but target is staging; validate scope/checks before merge |
| #103 | Draft | staging <- feature/path-booking-calendar-audit-fixes | Review against latest booking requirements |
| #104 | Draft | staging <- test/security-rpc-role-authorization | Security regression tests; keep until review |
| #94 | Draft | staging <- feature/app-wide-multilingual-language | Keep Draft unless explicitly authorized |

No pull request was merged or closed during this audit.

## CI observation

At the time of the final check, `main` HEAD was `b96cb0315555aa21b16ee12c6b422b1caf13306c` (Bun lockfile synchronization). GitHub Actions returned no workflow runs associated with that exact HEAD. Therefore the lockfile change is not yet proven by a fresh CI run.

## Safe reconciliation plan

### Gate 0 — Freeze risky operations
- Do not run `supabase db push`, `migration repair`, `migration up`, reset, or manual edits to `supabase_migrations.schema_migrations`.
- Do not merge PR #95 or #120.
- Preserve PR #94 as Draft.
- Keep Google Drive integration cancelled.

### Gate 1 — Establish canonical SQL source
1. Use current `main` as the candidate canonical source for reviewed, production-intended migrations, not as an instruction to replay every file.
2. For each applied migration record, locate its original SQL from Git history/PRs/commit tree or archived deployment artifacts.
3. Compare SQL bodies and effects, not only filenames, timestamps, or migration names.
4. Mark each migration as: exact match, renamed/re-timestamped equivalent, environment-specific equivalent, superseded, applied-but-source-missing, or unapplied candidate.
5. Identify the two Staging `member_dashboard_financial_privacy` entries and establish whether the second is an intentional corrective migration or an accidental duplicate before any cleanup.

### Gate 2 — Read-only schema and policy comparison
1. Export/inspect schema definitions for both projects.
2. Compare tables, columns, indexes, constraints, triggers, functions, RLS policies, grants, views and storage policies.
3. Review privileged SECURITY DEFINER functions and anonymous execute grants.
4. Record differences without changing either database.

### Gate 3 — Produce a forward-only migration plan
1. Generate new, timestamped, idempotent migrations only for verified schema differences.
2. Do not rewrite or delete already-applied migration history.
3. Test the migration sequence against a disposable/staging clone or backup.
4. Run Supabase advisors and role/RLS regression tests.
5. Obtain explicit approval before applying any change to Production.

### Gate 4 — Git branch integration
1. Do not bulk-merge staging into main.
2. Select feature-scoped PRs and rebase/recreate them from current main where needed.
3. Review PR #122 independently; it targets staging and is not a production release.
4. Review #103/#104/#106 as focused features/tests after checking dependencies.
5. Require green CI on the exact head commit before merge.
6. Keep #94 Draft.

## Release gates

Production migration execution remains blocked until:
- Every applied migration has an identified source or documented exception.
- SQL body equivalence is established for renamed migrations.
- Both schema snapshots have been compared.
- Duplicate/superseded Staging history is explained.
- A tested forward-only migration sequence and rollback/backup plan exist.
- The user explicitly authorizes Production changes.

## Audit conclusion

The current migration history is not safe to synchronize automatically. The discrepancy is not simply a missing set of migrations: the two environments have independent historical naming, re-timestamping, and environment-specific changes. The correct next action is source-SQL recovery plus read-only schema comparison, not bulk migration replay or history repair.

## Read-only live schema comparison (added 2026-12-29)

A read-only inspection of the `public` schema, RLS policies, public-schema functions and installed extensions was completed for both projects.

### Tables and columns

| Comparison | Production | Staging |
|---|---:|---:|
| Public tables | 20 | 31 |
| Public RLS policies | 36 | 63 |
| Public functions | 116 | 120 |
| SECURITY DEFINER public functions | 68 | 71 |

Table differences:
- Production-only table: `path_bookings_legacy` (legacy booking table).
- Staging-only tables (12): `bhajan_library_items`, `sundarkand_reader_sections`, `sundarkand_reader_bookmarks`, `mandal_music_playlists`, `mandal_music_playlist_items`, `birthday_notification_settings`, `birthday_notification_logs`, `app_release_metadata`, `mandal_notifications`, `bhajan_library_upload_sessions`, `birthday_notification_sms_webhook_tokens`, `birthday_notification_sms_events`.
- Two shared tables have staging-only columns:
  - `programs.related_links`.
  - `mandal_directory_members.date_of_birth`, `birthday_sms_opt_in`, `birthday_sms_opt_in_at`, `birthday_sms_consent_method`.

### RLS policy comparison

- The 36 Production policies matched by table and policy name have identical policy definitions in Staging.
- Staging has 31 additional policies associated mainly with its extra Bhajan, Sundarkand reader, music, notification and release-metadata tables.
- Production has four policies on `path_bookings_legacy`, which does not exist in Staging.
- This is a structural feature difference, not evidence that either environment is automatically safe or unsafe. Each additional policy still needs review against the intended role matrix.

### Function and execute-permission differences

- Production has 116 public-schema functions; Staging has 120.
- Production has 68 SECURITY DEFINER functions; Staging has 71.
- Production has four legacy path-booking functions not found in Staging: `decide_path_booking`, `delete_path_booking`, `get_path_booking_availability`, and `validate_path_booking_rules`.
- Staging has additional V2 reader/search, member dashboard, and other functions absent from Production.
- The common `get_mandal_financial_summary(uuid,text)` and `submit_expense_for_approval(...)` functions have EXECUTE for `authenticated` in Production but not in Staging. Their function bodies include `auth.uid()` and active-member checks, but this permission difference can still cause frontend behavior to differ between environments.
- Production's `validate_path_booking_rules()` is a SECURITY DEFINER trigger function with the default function ACL, which means the default PUBLIC execute grant is present. It returns `trigger` and is not a normal RPC entry point, but the grant should be reviewed and narrowed as a security-hygiene item.
- The comparison found no anonymous EXECUTE on the inspected SECURITY DEFINER functions in Staging. The Production trigger-function grant above is the one anonymous EXECUTE difference identified in this comparison.

### Installed extension differences

- Staging has `pg_cron` 1.6.4 and `pg_net` 0.20.4 installed.
- Production did not report either extension as installed.
- This is relevant to the birthday scheduler/worker implementation. Do not install extensions in Production until their exact use, configuration, required secrets, job definitions and operational readiness have been verified.

### Interpretation

The live schema comparison confirms that Staging is not simply a newer copy of Production. It contains the V2 Bhajan/reader/music/notification schema and additional functions/policies/extensions, while Production retains a legacy booking table and functions. The environments also differ in two shared table definitions and two authenticated function grants.

No change was made to resolve these differences. They must be reconciled feature-by-feature, with special attention to the role matrix, storage access, scheduled jobs, and the legacy-to-V2 booking transition.

### Scope limitations for this schema snapshot

This first live comparison covered public table inventory/columns, public RLS policy definitions, public function signatures/SECURITY DEFINER flags/execute privileges, and installed extensions. It did **not** yet complete a definition-level comparison of every index, constraint, trigger, view/materialized view, storage.objects policy, bucket setting, scheduled job, or full function body. The function-body spot check covered the three Production functions listed above only. These are explicit remaining audit items; do not treat this snapshot as a complete schema diff.

## Storage, object access and deeper schema comparison (2026-12-29)

### Storage buckets

| Bucket | Production | Staging |
|---|---|---|
| `mandal-cloud-backups` | Private, 50 MiB, JSON only | Same |
| `program-event-photos` | Public, 5 MiB, JPEG/PNG/WebP | Same |
| `bhajan-library` | Not present | Private, 50 MiB, PDF/DOC/DOCX/TXT/RTF |

All five existing Storage object policies are identical between Production and Staging. The policies constrain backup objects to an admin's own Mandal folder and program-photo upload/delete to a current account manager. The Bhajan bucket is missing from Production, so Bhajan Library deployment is not complete there.

No Storage bucket or policy was changed.

### Indexes, constraints, triggers and views

| Object type | Production | Staging |
|---|---:|---:|
| Indexes | 48 | 80 |
| Constraints | 130 | 188 |
| Public triggers | 12 | 12 |
| Public views | 0 | 0 |

The large difference is primarily associated with Staging-only V2 tables (Bhajan, reader, music, notifications, release metadata) and Production's legacy path-booking table. Trigger counts are equal, but count equality is not proof that trigger definitions or target functions are equivalent. Definition-level verification remains a follow-up before release.

### Supabase advisor results

Both projects report all three advisor categories (security, performance, health) as complete. Warning-level findings include:

- Leaked-password protection disabled in both environments.
- SECURITY DEFINER functions executable by authenticated users: 59 reported in Production and 57 in Staging. This is not automatically a vulnerability; each function must be checked for explicit caller/role/mandal authorization.
- Production additionally reports one anonymous-executable SECURITY DEFINER function: `validate_path_booking_rules()`. It is a trigger-returning function, not intended as a normal client RPC. Review and revoke unnecessary PUBLIC/anon execution.
- Extension `citext` is installed in the `public` schema in both environments.
- Multiple permissive policies on `path_booking_settings`: one reported in Production and three in Staging.
- Staging also reports informational items including RLS-enabled tables with no policies (admin PIN tables, Bhajan upload sessions and SMS webhook token table). RLS with no policies blocks ordinary API access by default; verify service/RPC-only access is intentional.
- Staging reports 43 unindexed foreign keys and 9 unused indexes in the returned performance findings. These are candidates for workload review, not instructions to add/drop indexes blindly.

Remediation references:
- [SECURITY DEFINER / anonymous execution](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [Authenticated SECURITY DEFINER execution](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [Leaked password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
- [Multiple permissive policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies)
- [Unindexed foreign keys](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys)

## Focused PR review

### PR #122 — Dashboard/navigation styling
- Open, non-draft; base `staging`; 5 files changed.
- GitHub reports a clean mergeable state, but no check runs were attached to its current head when inspected.
- Scope includes app display name, navigation hover styling, dashboard/program card styling and global CSS.
- It does not update Production and should not be described as a production release.
- Recommendation: keep open; require a fresh CI run and visual/mobile review before merging into Staging.

### PR #103 — Path Booking and Member financial privacy
- Open Draft; base `staging`; 11 files changed.
- Three checks on the head passed: TypeScript/Vite build, Android staging APK, and migrations.
- Changes include booking calendar UI/service, dashboard role privacy, four new migration files and Android launcher icon generation.
- The four migration filenames inspected were not found as applied versions in either live project's migration history at this check. This is a critical history/source reconciliation item: passing a migration CI check does not establish that the live schema has those migrations applied.
- Recommendation: keep Draft until the four migrations are individually compared to live definitions and the PR's role/booking behavior is tested against the current Staging schema. Do not apply these files to Production based only on green PR checks.

### PR #94 and documentation PR #134
- PR #94 remains Draft as requested.
- PR #134 remains Draft and contains this audit document only. It is not merged.

## Latest CI status

The current `main` HEAD remains `b96cb0315555aa21b16ee12c6b422b1caf13306c`. It has zero check runs attached. Recent workflow runs exist for an earlier SHA (`ce9c8e4c8ae7825e71dc5b9938379104063610ad)): Android Production APK and repository security scan passed, while CI Quality & Security Checks, Supabase integration validation, and Admin role management UI validation failed. Therefore main is not yet certified green at its current HEAD.


## PR #103 SQL body verification — 2026-12-29

The four SQL files were fetched from the exact PR head (refs/pull/103/head) and compared with live migration ledgers and read-only catalog definitions.

### Live function definitions verified

The following function-definition MD5 values were identical in Production and Staging at the time of inspection:

| Function | Live definition MD5 | Production vs Staging |
|---|---|---|
| create_path_booking(uuid,text,text,text,text) | 0c007dc31bdda1801a26115f44c09030 | Identical |
| get_dashboard_overview() | e00374540be0c7f22290299d2f4aa59a | Identical |
| get_path_booking_calendar(date,date) | dc5f46e14b1cce8d7f3bb80b697199c4 | Identical |
| get_path_booking_program_events(date,date) | 0a1ef081d4eb35c4ba57f1cb5944c51e | Identical |
| review_path_booking(uuid,text,uuid,text) | e71fbaa03e984ab3c34e7994e7b602ed | Identical |

This establishes current cross-environment equality for these definitions only. It does not prove that every PR migration file is byte-for-byte equivalent to the SQL that originally produced them.

### Important incompatibility in PR #103 dashboard migration

The PR file 20261228110000_member_dashboard_financial_privacy.sql replaces public.get_dashboard_overview() with a new, full implementation. The live Production and Staging function is currently a privacy wrapper that calls get_dashboard_overview_unredacted() and removes the financial keys for roles other than Admin/Co-Admin.

The PR replacement instead reimplements role lookup and dashboard JSON construction directly. It adds financialsHidden: true, which the PR frontend's loadUserDashboardOverview() explicitly requires, but it does not preserve the existing wrapper implementation or demonstrate that all existing dashboard payload fields/behavior are retained. This is a functional replacement, not merely a grant or policy adjustment.

**Blocker:** do not apply this migration as-is to either environment. First compare the complete output contract of get_dashboard_overview_unredacted() and the frontend consumers, then produce a narrowly scoped change that preserves existing Admin/Co-Admin dashboard behavior while explicitly returning financialsHidden: true for Member/User.

### Booking migration observations

- The PR's 20261228100000_path_booking_calendar_audit_fixes.sql redefines review_path_booking(). The live Production and Staging definitions are identical to each other, but their error wording differs from the PR file. Therefore the PR file is not proven to be the exact applied SQL source.
- The PR's booking/calendar RPC signatures and current live return shape match the frontend's expected RPC signatures at the catalog level.
- The live path_booking_slots catalog contains multiple same-purpose CHECK constraints under different names (including duplicate booking-type and day/venue checks). This is redundant constraint state; do not drop any until source and dependency review confirms which names are safe to remove.
- The PR's reconciliation guard is a catalog assertion block. It is not present as an applied migration record in either environment; the PR description says it was manually executed. A manual execution cannot be verified from the migration ledger alone.

### Migration history conclusion for PR #103

The live ledgers contain differently named/timestamped records for the calendar audit fixes, dashboard financial privacy, and program-event feed. Current live function hashes show the environments agree on several booking/calendar definitions, but the PR's dashboard replacement is not the same implementation as the current live wrapper. Do not replay all four PR files merely because the PR CI passed or because related features are present in the databases.

Required next step: recover the original applied SQL for each environment-specific ledger entry, compare complete SQL bodies and side effects, and revise PR #103 to avoid overwriting the existing dashboard wrapper without preserving its full contract.


## Correction and refinement — Dashboard privacy migration (2026-12-29)

A deeper read-only comparison of the complete live `get_dashboard_overview_unredacted()` body, the live `get_dashboard_overview()` wrapper, and PR #103 migration `20261228110000_member_dashboard_financial_privacy.sql` refines the earlier blocker assessment.

- Production and Staging currently have identical `get_dashboard_overview()` wrappers. Each calls `get_dashboard_overview_unredacted()` and removes six financial aggregate keys for non-Admin/Co-Admin roles.
- The unredacted function body in both environments matches the Admin/Co-Admin aggregation logic copied into the PR migration. The PR migration adds an explicit Member/User branch that returns only Mandal identity, `financialsHidden: true`, and upcoming event data. Therefore, the PR migration's Admin/Co-Admin JSON aggregation is not shown to lose the existing aggregate contract; the earlier statement that it was an unverified functional replacement was too strong and is corrected here.
- The PR's `get_dashboard_overview()` replacement still needs regression tests for Admin, Co-Admin, Member, approved non-member User, inactive member, and unapproved account scenarios before release. In particular, test that Member/User responses contain no financial keys and include `financialsHidden: true`.
- `get_member_dashboard_summary(uuid)` is present only in Staging and its live EXECUTE grant is only `postgres`; Production does not expose this function. The PR's revoke from PUBLIC/anon/authenticated does not remove a current client grant in either environment based on the inspected ACLs.
- `get_dashboard_overview()` and `get_path_booking_calendar(date,date)` are executable by `authenticated` and `postgres` in both environments; their unredacted/internal companion function is executable only by `postgres`.

### Current live booking/dashboard migration ledger context

The refreshed live migration ledgers show that both environments have their own applied records for dashboard privacy, path-booking calendar fixes, program events, contract guard, and direct-time request/review wording. Production records include environment-specific names/versions (for example `production_dashboard_member_user_financial_privacy`, `restrict_dashboard_financial_visibility`, and `path_booking_program_events`); Staging contains both earlier and later records named `member_dashboard_financial_privacy`, plus corresponding calendar/program-event records. This confirms why the PR files must not be replayed as a bundle. Compare each environment-specific migration's actual SQL and current catalog effect before deciding whether a tracked reconciliation migration is needed.

**Revised conclusion:** the immediate release blocker is not a demonstrated loss of Admin dashboard aggregation. It is the lack of complete authenticated role-session regression evidence and the need to reconcile the independently applied SQL into a clean, tracked source history. The separate Main-vs-V2 frontend integration blocker remains: Main's legacy Path Booking frontend must be reconciled with the slot-based Production RPC/schema before a Production app release.


## Main branch vs PR #103 — direct-time booking compatibility (2026-12-29)

A read-only comparison of current `main` source, PR #103 source, and both live databases identified a more specific booking integration risk.

### Current Main implementation

- `src/services/pathBookingService.ts` is already a compatibility wrapper over `v2PathBookingService`; it maps the current booking UI to the V2 data model.
- Main's `src/services/v2PathBookingService.ts` creates user/member requests with caller-selected `serviceDate`, `startTime`, `endTime`, and `bookingType`, by calling `create_path_booking_request`.
- Main's wrapper enforces the Saturday Mandir time as 18:00–21:30 and permits user-entered time on non-Saturday HOME/OTHER requests. This is the current direct-time request workflow requested by the product owner.
- The live `create_path_booking_request(date,time,time,text,text,text,text,text)` function exists in both Production and Staging, is SECURITY DEFINER with an empty search_path, and has the same definition MD5 in both environments: `a0ef0ad92e51ea3e1c457572c55c832c`. EXECUTE is granted to `authenticated` and `postgres` only in both environments.
- Its server-side validation enforces future dates, valid time ranges, TEMPLE only on Saturday with the fixed 18:00–21:30 time, HOME/OTHER only on non-Saturday, approved Mandal access, and required applicant details.

### PR #103 compatibility risk

- PR #103's `v2PathBookingService.ts` uses the older slot-selection request contract: `createRequest({slotId, familyName, mobile, address, ...})` calls `create_path_booking(p_slot_id, ...)`.
- PR #103's `PathBookingPanel.tsx` is based on selecting manager-published slots. It is not a drop-in replacement for Main's current direct-time request workflow.
- Replacing Main's service with the PR #103 service/component wholesale would regress the requirement that users/members submit their own time for non-Saturday bookings. It would also change the current `pathBookingService` adapter contract and needs a separately designed migration of UI/service behavior.
- PR #103's Dashboard component is also a reduced implementation compared with Main's current Dashboard, which includes the booking banner, Mandal branding, Instagram card, notifications, manager quick actions, manager-only finance sections and existing event widgets. Do not replace Main's Dashboard wholesale with the PR #103 version.

### Current Main dashboard role behavior

Main's `normalizeDashboardOverview()` whitelists aggregate fields and forces all financial totals to zero for Member/User. Main's Dashboard renders the financial summaries and manager quick actions only when `canManageDashboard` is true. This means the current Main frontend does not require the PR #103 `financialsHidden` field to hide financial summaries; the live RPC wrapper already removes the financial keys for non-manager roles.

### Source-history gap

The Production and Staging migration ledgers contain applied records for `path_booking_direct_time_requests` and `path_booking_review_wording` (versions `20261229055441` and `20261229061415` respectively). The corresponding timestamped SQL paths were not found on `main`, `staging`, or PR #103's head when checked. This is an applied-but-source-missing item until the original SQL is recovered from the deployment/SQL editor history or another authoritative artifact. Do not recreate it from the live function body and pretend it is the original migration source; if source recovery fails, create a clearly documented forward-only baseline/reconciliation migration after full review.

### Revised integration recommendation

1. Preserve Main's direct-time `pathBookingService` and `v2PathBookingService` contract.
2. Do not merge PR #103 wholesale or replace Main's Dashboard.
3. If the month-grid Dindarshika UI is still desired, port only its calendar presentation into a focused Main-based branch, retaining direct-time booking submission and the existing event/notification/dashboard widgets.
4. Complete role-session tests for Admin, Co-Admin, Member and approved User, and test that Members/Users can only view their own booking request details while calendar availability exposes no applicant details.
5. Recover the missing SQL source and reconcile the applied migration ledger before preparing a Production release.

## Product-owner booking UI baseline update (2026-12-29)

The product owner confirmed that the latest AI Studio booking UI changes are the current baseline. These requirements supersede any earlier calendar styling proposal in this audit or in other branches:

- A single compact **पाठ बुकिंग** rule banner sits above the calendar. It replaces duplicate rule banners, removes the extra **सर्व** button, adapts its rule text to the selected **शनिवार मंदिर** or **इतर दिवस** filter, and retains the **पाठ बुकिंग** action button.
- For both booking types, available dates use a green highlighted box and **उपलब्ध** badge; the date popup says **बुकिंग उपलब्ध आहे**.
- Confirmed booked dates use a red highlighted box, show the booker's name, and use the matching Saturday-temple or other-day booking message.
- Past/today dates and dates that do not match the selected booking type's weekday rule are unavailable; the popup says **बुकिंग उपलब्ध नाही आहे** and the calendar says **उपलब्ध नाही**.
- Both booking forms allow a freely editable **एकूण सहभागी संख्या** value; it must not snap back to 1.
- In the Other-Day form, selecting **घरी (Home)** or **इतर ठिकाण (Other Location)** reveals its address field immediately below the venue selector.
- Member and regular User roles see booked dates on the calendar only. Booking cards and request lists inside the **पाठ बुकिंग** sections remain Admin/Co-Admin only.

### Integration guard

- Do not replace, restyle away, or otherwise regress these AI Studio behaviours when integrating other branches.
- Draft PR #135 (feature/main-dindarshika-booking-calendar) proposed neutral eligible dates and removal of green availability badges, which conflicts with this confirmed baseline. It was closed unmerged on 2026-12-29; its branch must not be merged or used as the source for calendar UI work.
- Any future calendar changes must be based on the latest AI Studio source and preserve the direct-time request flow, participant count, dynamic venue address, and role-specific request-list visibility.
- This is a product/UI baseline note only. No application code, Supabase schema, migrations, booking RPCs, or live data were changed by this addendum.

## Production release readiness audit — 2026-12-29 (refreshed)

This addendum records the current Main-vs-Staging comparison and app/backend gaps found during preparation for a **Production-only signed APK**. It is read-only evidence; no Production or Staging data/schema was changed.

### Current branch baseline

- Current Main SHA from the refreshed branch comparison: `653d8471f6c485429a383a58971ed49ab9d121ec`.
- Current comparison `main...staging`: Staging is 55 commits ahead and 194 commits behind Main (merge base `76bcc2eafe2a9cd7d2911cae31b3cd3120e0c325`).
- This supersedes the earlier 55-ahead/188-behind snapshot above. The divergence remains too large for bulk synchronization.
- No GitHub Actions runs were returned for the refreshed Main SHA when checked.

### Production database feature gaps

A fresh verbose public-table inventory confirms 20 Production tables and 31 Staging tables. The 12 tables present only in Staging are:

`bhajan_library_items`, `sundarkand_reader_sections`, `sundarkand_reader_bookmarks`, `mandal_music_playlists`, `mandal_music_playlist_items`, `birthday_notification_settings`, `birthday_notification_logs`, `app_release_metadata`, `mandal_notifications`, `bhajan_library_upload_sessions`, `birthday_notification_sms_webhook_tokens`, and `birthday_notification_sms_events`.

The Production Storage inventory has only `mandal-cloud-backups` and `program-event-photos`; the private `bhajan-library` bucket (50 MiB; PDF/DOC/DOCX/TXT/RTF) exists only in Staging.

These gaps do not authorize replaying every Staging migration. Birthday SMS/cron work and any cancelled Google Drive/OAuth work must be explicitly excluded or redesigned according to current product decisions before a Production migration plan is prepared.

### Main frontend persistence gaps

The current Main implementations were inspected directly:

- `src/services/bhajanCollectionService.ts` is a frontend-only adapter. Custom documents, edits, favourites, ordering and collection-cover preferences use browser localStorage; `listDocuments()` returns `backendConnected: false`.
- `src/services/musicPlaylistService.ts` is an in-memory preview adapter. Tracks are not persisted to Supabase and are lost when the app process reloads.
- `src/services/sundarkandReaderService.ts` loads the bundled `src/data/sundarkand.json` text offline and stores reader preferences, bookmarks, cover metadata and local verse overrides in browser localStorage. This is a valid offline-reader base, but it is not a shared cloud bookmark/content service.
- Staging has Supabase-backed Bhajan and Music service implementations and corresponding schema/function assets, but those files are on a heavily diverged branch and must be ported/reviewed as focused changes rather than bulk-merged.

Production therefore cannot be declared complete for shared Bhajan Library uploads or cloud-synced Music playlists until the reviewed backend services, Edge Function, private bucket, table schema, Storage policies and role authorization are integrated and tested.

### Path Booking participant-count gap

The live Production and Staging `create_path_booking_request` RPCs have the same eight-argument signature:
`(p_service_date date, p_start_time time, p_end_time time, p_booking_type text, p_family_name text, p_mobile text, p_address text, p_special_instructions text)`.

The live `path_bookings` table in both environments has no `participants_count` column. Main's `PathBookingFormModals.tsx` already includes editable **एकूण सहभागी संख्या** inputs for both Saturday and Other-Day forms, validates the entered value, and passes it to `pathBookingService.createBooking()`. However, `pathBookingService.ts` drops the value when calling `v2PathBookingService`, and `toBookingModel()` maps every returned row to `participantsCount: 1`. The live RPC does not accept or persist a participant count.

The UI input is present, but the value is not persisted or returned. A reviewed additive schema/RPC change and service mapping update are required before release; do not treat the existing frontend input as end-to-end complete.

### Production APK workflow review

Main contains `.github/workflows/android-production-apk.yml`, but the current workflow:
- Runs automatically on selected pushes to Main as well as manual dispatch.
- Always builds and uploads a **Debug APK**.
- Builds and uploads a signed Release APK only if all four Android signing secrets happen to be present; otherwise it succeeds after explaining that signed release was skipped.
- Does not fail closed when signing secrets are absent.

This does not meet the product owner's instruction to test **only a signed Production APK**. Before release, change the workflow to manual-only, require all four signing secrets before doing the build, build only the Release variant, verify the APK signature, and upload only the signed Production APK (plus checksum). Do not provide a Staging Debug APK as the user's test artifact.

The existing workflow's Production Supabase URL is explicitly constrained to the Production project. Keep that safeguard. Do not use Vercel or change hosting as part of APK generation.

### Current app source and feature status

- Main's `capacitor.config.ts` has app name `Shri Sundarkand Mandal Urjanagar`, app ID `com.sundarkandmandal.hisabvyavasthapan`, and webDir `dist`.
- Main has the Android production workflow and the SVG launcher/splash source assets. The native `android/` project is generated in CI if absent.
- Main includes the bundled Sundarkand JSON reader and YouTube UI, but the Music persistence adapter is still preview-only.
- The current Main Path Booking service uses the direct-time RPC contract. Preserve it; do not replace it with PR #103's slot-picker flow.
- Keep the latest AI Studio calendar/banner, green available date state, red booked date state, editable participant count, dynamic Home/Other address field, and Admin/Co-Admin-only booking request lists as hard release requirements.

### Focused integration decisions

- PR #122 and PR #136 are Staging presentation-only work. They are not Production release candidates and are not prerequisites for the Production APK unless their visual changes are deliberately ported and validated on a Main-based branch.
- PR #94 remains Draft/unmerged unless separately authorized; do not bulk-merge its 211-commit branch.
- PR #103 remains Draft and must not replace the direct-time booking UX or Main Dashboard wholesale.
- PR #106 is stacked on PR #104's branch, not Main. Its Bhajan viewer/security/service work is a candidate for focused porting, but first reconcile its dependencies and review authorization and file-serving behavior.
- PR #96 adds five-department accounting, an expansion not part of the confirmed current product scope; keep it out unless explicitly approved.
- Do not enable birthday SMS, Google Drive, or any cancelled integration merely because related Staging migrations/functions exist.

### Release blockers and next sequence

1. Recover authoritative SQL source for the already-applied direct-time request and review-wording migrations; do not invent historical source files.
2. Create a Main-based integration branch and port only the approved Supabase-backed Bhajan/Music functionality and its minimal dependencies.
3. Implement the participant-count field end-to-end (UI, typed service, table, RPC, validation, tests) while preserving direct-time booking and the confirmed AI Studio UI baseline.
4. Reconcile the minimal required Bhajan/Music/reader schema, Storage bucket and policies against both live migration ledgers. Test the forward-only migration sequence on Staging/disposable database before Production approval.
5. Run authenticated role regression tests for Admin, Co-Admin, Member and approved User; verify financial privacy and booking request visibility.
6. Complete visual/device QA and clean CI on the exact Main-based release commit.
7. Harden the Production APK workflow to fail closed and produce only a verified signed Release APK. Confirm signing secrets are configured without exposing their values.
8. Take/verify a recoverable Production backup and obtain explicit approval before any Production schema mutation.
9. Only after the above gates pass, manually build the signed Production APK for the user's test.

No migration, schema change, data write, PR merge, deployment, signing-secret change, or Production APK build was performed as part of this addendum.
