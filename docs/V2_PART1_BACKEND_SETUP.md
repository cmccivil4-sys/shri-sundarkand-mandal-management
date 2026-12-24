# Version 2.0 – Part 1 Backend Setup and Operations

## Environment boundary

- All Version 2.0 backend migrations and Edge Functions in this branch target the Staging Supabase project only.
- Production Supabase was not migrated.
- GitHub branch: `backend/v2-part1-staging`
- PR target: `staging`
- Vercel Preview deployments use the Staging Supabase URL and publishable key. Production environment variables remain scoped to Production.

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

## Bhajan Library and Google Drive

- Bhajan metadata is in `bhajan_library_items`; Drive file IDs are stored, never public Drive URLs.
- Supported files: PDF, DOC, DOCX, TXT, RTF. Maximum size: 50 MiB.
- Files are uploaded to a private Mandal-owned Google Drive folder through a resumable upload session. The OAuth refresh token is AES-GCM encrypted before storage.
- Edge Functions:
  - `google-drive-connect`: Admin/Co-Admin OAuth connect, status, disconnect, and callback.
  - `bhajan-library`: list, upload session, finalize, download, update metadata, delete.
- Google OAuth redirect URI:
  `https://huxatfgikzdqptxpxbal.supabase.co/functions/v1/google-drive-connect`
- Required Supabase Edge Function secrets:
  - `GOOGLE_CLIENT_ID`
  - `GOOGLE_CLIENT_SECRET`
  - `GOOGLE_REDIRECT_URI` (exact value above)
  - `GOOGLE_TOKEN_ENCRYPTION_KEY` (base64 encoding of 32 cryptographically random bytes)
  - `ALLOWED_ORIGINS` (optional comma-separated trusted origins; project preview deployments are matched by a restricted Vercel hostname rule)
  - `DRIVE_CONNECT_REDIRECT_URL` (optional fallback if browser Origin is absent)
- Configure a Google OAuth Web application and add the redirect URI above. Grant the app Drive file access and user email identity scopes. Do not place Google client secrets in Vercel frontend variables.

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
  - `google-drive-connect` (JWT gateway disabled; callback uses single-use expiring OAuth state, while management actions verify the caller token and manager role)
  - `bhajan-library` (JWT verification enabled)
  - `birthday-notifications` (JWT gateway disabled; requires a private cron bearer secret)
- Google OAuth, Drive file transfer, and Brevo SMS end-to-end tests remain blocked until the required secrets and Google/Brevo account settings are supplied.
- No Production migration, Production Edge Function deployment, Production scheduler activation, or SMS send was performed.
