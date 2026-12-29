# Phase 1 — Supabase migration reconciliation and safe integration plan

Audit date: 2026-12-29  
Repository: `cmccivil4-sys/shri-sundarkand-mandal-management`  
Audit base: `main` at `b96cb0315555aa21b16ee12c6b422b1caf13306c`

## Scope and safety

This is a read-only reconciliation report. No SQL was executed against either Supabase project, no migration history was changed, no data/schema was changed, and no application pull request was merged.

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
- 188 commits behind staging (main contains 188 commits not present in staging).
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
