# Version 2.0 – Part 1 Backend Setup and Operations

## Environment boundary

- All Version 2.0 backend migrations and Edge Functions in this branch target the Staging Supabase project only.
- Production Supabase was not migrated.
- GitHub branch: `backend/v2-part1-staging`
- PR target: `staging`
- The application source is managed through GitHub and Google AI Studio. Android APKs are built from GitHub Actions. Vercel deployments and Google Drive integration are not part of the active plan.

## Role authorization baseline

- `get_current_mandal_context()` returns the active Mandal and normalized role for Admin, Co-Admin, Member, and approved User; frontend services should use this RPC rather than assuming every approved User has a `mandal_members` row.

- Admin and Co-Admin are manager roles for programs, Path Booking, Bhajan Library, Reader content, Music playlists, release metadata, and their existing permitted management features.
- Member and approved User are readers for published Programs, Path Booking availability, published Bhajans, approved Reader sections, published Music playlists, published release metadata, and their own in-app notifications/bookmarks.
- Member/User do not gain SELECT access to financial transactions, monthly reports, or the member directory.
- User remains represented by an approved registration request without a `mandal_members` row. This preserves the existing account-designation workflow; the new helper recognizes that approved User state.
- Dashboard continues to use the existing aggregate-only `get_dashboard_overview()` RPC.

## Path Booking

- Admin/Co-Admin create Saturday slots in `path_booking_slots`.
- Members and approved Users see active slots and submit a request with family name, mobile, full address, and optional instructions.
- New requests are Pending and do not reserve a time.
- Admin/Co-Admin approve, reject, reschedule, or cancel using `review_path_booking`.
- Approval is serialized per Mandal and checks confirmed/rescheduled bookings for overlapping time windows. The configured travel buffer is applied on both sides.
- Admin contact phone and travel buffer are configured in `path_booking_settings`.
- Booking requests and status changes create in-app notifications and append audit events.

## Bhajan Library and Supabase Storage

- Bhajan metadata is stored in `bhajan_library_items`; files are stored in the private Supabase Storage bucket `bhajan-library`.
- Google Drive integration is cancelled and out of scope. Do not configure Google OAuth, Drive folders, Drive secrets, or call `google-drive-connect`.
- Supported files: PDF, DOC, DOCX, TXT, RTF. Maximum size: 50 MiB.
- Edge Function: `bhajan-library` (JWT verification enabled).
- Admin/Co-Admin create a short-lived upload session. Upload the binary using TUS against the returned resumable endpoint with the returned upload token/signature and 6 MiB chunks.
- Finalization verifies session ownership, expiry, actual object size and MIME type before inserting metadata.
- Members and approved Users receive published/approved metadata only and cannot use the download action. Admin/Co-Admin can obtain short-lived private signed URLs for administrative review. Do not show download controls to ordinary users; never create public URLs.
- Expired unconsumed upload sessions are cleaned by the server-side maintenance function. Never query `storage.objects` directly from the frontend.

## Sundarkand Reader

- `sundarkand_reader_sections` stores Mandal-approved sections with source attribution and approval status.
- `sundarkand_reader_bookmarks` stores per-user reading position.
- No scripture text has been seeded. Only text supplied and approved by the Mandal should be added.

## Music

- `mandal_music_playlists` and `mandal_music_playlist_items` store playlists and validated 11-character YouTube video IDs.
- Only published playlists are visible to Member/User. Admin/Co-Admin manage playlist metadata.
- YouTube playback remains a frontend responsibility; CSP must be reviewed before enabling iframe playback.

## Birthday notifications

- Directory records now support date of birth and explicit birthday SMS consent metadata.
- SMS opt-in defaults to false. A record cannot be opted in without a consent timestamp and method.
- `birthday_notification_settings.sms_enabled` defaults to false.
- `birthday-notifications` creates in-app reminders for Admin/Co-Admin and sends Brevo transactional SMS only when the Mandal setting is enabled, the individual member has recorded opt-in, and Brevo configuration is present.
- Supabase Cron runs hourly and checks each Mandal's configured local send hour. The bearer secret is generated and stored in Supabase Vault as `v2_birthday_cron_secret`; the Edge Function validates the dedicated `x-cron-secret` header through a service-role-only RPC. `v2_project_url` and `v2_publishable_key` are also stored in Vault for `pg_net` requests.
- Required Edge Function secrets:
  - `BREVO_API_KEY`
  - `BREVO_SMS_SENDER` (registered/approved sender for India)
  - `BREVO_SMS_TEMPLATE_ID` (active transactional SMS template)
- Do not enable SMS until consent records, sender registration, template approval, and account credits have been verified. No SMS has been sent by this implementation.

## Other backend contracts

- `programs.related_links` stores program-specific related links as JSON array data.
- `app_release_metadata` stores release notes, build number, minimum supported version, download URL, channel, and mandatory-update flag.
- `mandal_notifications` stores user-scoped in-app notifications.
- `birthday_notification_logs` and `admin_audit_log` provide idempotency/audit history.

## Staging verification performed

- All ten Version 2.0 migrations applied successfully to Staging.
- Program reader smoke tests: Member and approved User each saw a test Program row while seeing zero test transaction rows.
- Library/Reader/Music/release smoke test: approved User saw only published/approved content; directory and financial rows remained hidden.
- Path Booking conflict test: first overlapping request approved, second remained Pending after the expected conflict was caught; status notification was created.
- Supabase `pg_cron` and `pg_net` enabled; hourly Staging job `v2-birthday-notifications-hourly` is active. Vault secret verification passed; the Edge Function was invoked through pg_net and returned HTTP 200.
- Edge Functions deployed to Staging:
  - `bhajan-library` (JWT verification enabled; private Supabase Storage only)
  - `birthday-notifications` (JWT gateway disabled; requires a private cron bearer secret)
- Google Drive and OAuth setup are not part of this project plan. Brevo SMS end-to-end tests remain blocked until the required secrets, consent records, sender registration and template approval are verified.
- No Production migration, Production Edge Function deployment, Production scheduler activation, or SMS send was performed.
