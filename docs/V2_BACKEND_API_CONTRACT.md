# Version 2.0 Backend API Contract

This document is the frontend integration contract for Version 2.0. All implementation and testing described here is Staging-only until a separate Production approval is given.

## Global rules

- Use the authenticated Supabase client/session for all user-facing requests. Never place a service-role key, Brevo API key, or other secret in frontend code.
- Resolve the current Mandal and role through `get_current_mandal_context()`; do not infer role from local storage or editable profile fields.
- Roles returned by the context RPC: `admin`, `sub_admin` (Co-Admin), `member`, and `user`.
- Backend RLS/RPC authorization is authoritative. UI hiding is not a security boundary.
- Ordinary User role has Dashboard view-only, Program view-only, own Path Booking requests, safe booking calendar availability, published Bhajan/Reader/Music content, and no financial or member-management access.
- User Dashboard response has `financialsHidden: true` and omits all financial totals. Do not render regular or program financial figures for User.
- Do not query `transactions` or `monthly_archives` directly for User. Both are manager-only.
- No Google Drive integration exists in the active plan. Do not call `google-drive-connect` (it returns HTTP 410).

## User Accounts and privileged role changes

- Use `set_mandal_user_account_role(p_mandal_id, p_target_user_id, p_role)` for ordinary designation changes such as `user`, `member`, and Admin-authorized Co-Admin changes.
- This direct RPC deliberately rejects `p_role = 'admin'` and rejects direct demotion of an existing Admin.
- Admin promotion must use `request_admin_promotion` followed by approval from a different active Admin using `approve_admin_promotion`.
- Admin removal/demotion must use `request_admin_removal` followed by approval from a different active Admin using `approve_admin_removal`.
- Admins can reject or withdraw eligible requests using `reject_admin_approval` and `withdraw_admin_approval`.
- Co-Admins cannot grant or remove Admin/Co-Admin privileges.
- The Staging project currently has only one active Admin, so the two-Admin approval flow cannot be end-to-end tested there until a second Admin account is available. Do not weaken the dual-approval requirement to make the test pass.

## Identity and Dashboard

### Current Mandal context
Call RPC `get_current_mandal_context()` after authentication and on session/role changes. Use returned `mandal_id` and `role` for route guards and API context.

### Dashboard
Call RPC `get_dashboard_overview()`.
- Admin/Co-Admin: receives the permitted regular and program aggregate summaries and upcoming events.
- Member: receives only the aggregates permitted by the current backend response and has no transaction write access.
- User: receives Mandal identity and upcoming-event information only, `financialsHidden: true`, and no regular/program financial keys. Treat the absence of financial keys as intentional; do not substitute zero values.

## Path Booking

### Safe calendar
Call RPC `get_path_booking_calendar(p_from_date, p_to_date)`.
- Maximum requested range: 90 days.
- Returns only service date, start time, end time and availability (`AVAILABLE` / `BOOKED`).
- The function applies the configured travel buffer.
- Never fetch or expose another family's name, mobile, address, instructions, or booking ID to User role.
- The User calendar must render only the availability result, not raw `path_bookings` rows.

### Request creation
Call RPC `create_path_booking(p_slot_id, p_family_name, p_mobile, p_address, p_special_instructions)`.
- Authenticated, approved Mandal reader access is required.
- Saturday slots only; past slots rejected.
- Creates a `PENDING` request and notifies Admin/Co-Admin.
- User can view only their own booking requests/status.

### Manager review
Call RPC `review_path_booking(p_booking_id, p_action, p_new_slot_id, p_admin_notes)`.
- Admin/Co-Admin only.
- Actions: `APPROVE`, `REJECT`, `RESCHEDULE`, `CANCEL`.
- Approval/reschedule uses a Mandal-scoped advisory lock and overlap check, including configured travel buffer. Pending requests do not block a slot.
- Status changes create an in-app notification for the requester.

### Settings and slots
- `path_booking_settings`: Admin/Co-Admin write; approved readers can read admin contact phone, booking instructions and travel buffer.
- `path_booking_slots`: Admin/Co-Admin manage; approved readers can read slot date/time/active state.
- Slots must be Saturdays. Default travel buffer is zero until an Admin changes it.

## Bhajan Library

Edge Function: `POST /functions/v1/bhajan-library` with the signed-in user's Bearer token.

### Actions
- `list`: body `{ "action": "list" }`. RLS returns manager-visible items to managers and published items to approved readers.
- `upload_session`: Admin/Co-Admin only. Required body fields: `fileName`, `mimeType`, `fileSize`, `title`. Returns `upload_session_id`, `storage_path`, `upload_token`, `resumable_endpoint`, and `upload_signature_header: "x-signature"`.
- Upload the binary using TUS against the returned resumable endpoint, using the returned token in the `x-signature` header and TUS metadata `bucketName=bhajan-library`, `objectName=<storage_path>`, `contentType=<mimeType>`. Use 6 MiB chunks.
- `finalize_upload`: Admin/Co-Admin only. Required `uploadSessionId` and `title`; optional `language`, `firstLine`, `category`, `isPublished`. The server verifies session ownership, expiry, actual object size and MIME type before inserting metadata.
- `download`: Admin/Co-Admin only; body `{ "action": "download", "itemId": "<uuid>" }`. Returns a short-lived private signed `download_url` for manager-side administrative review. Member/User requests are rejected by the Edge Function; do not show download buttons or actions to ordinary users.
- `update`: Admin/Co-Admin only; accepts `itemId` and supported metadata fields.
- `delete`: Admin/Co-Admin only; accepts `itemId`.

Storage contract:
- Bucket `bhajan-library` is private.
- Per-file limit: 50 MiB (also the current Free-plan global maximum).
- Allowed MIME types: PDF, DOC, DOCX, TXT and RTF.
- Never create public URLs or query `storage.objects` directly from the frontend.
- Expired unconsumed upload sessions and expired per-message SMS webhook tokens are cleaned hourly by the server-side maintenance function; consumed upload-session metadata is retained for seven days.
- Supabase Free organization storage quota is 1 GB total across buckets/projects in the organization; monitor usage before bulk uploads.

### Search
- Call RPC `search_sundarkand_reader(p_mandal_id, p_query, p_language, p_limit)` for approved Reader content. It returns section metadata and a plain-text excerpt; managers can also search unapproved sections for review.
- Call RPC `search_bhajan_library(p_mandal_id, p_query, p_language, p_category, p_limit)` for Bhajan title/first-line/category search. It returns metadata only, never a storage path.
- Search text must be 2–120 characters; limit is clamped to 1–50. Search results respect approved/published visibility.
- Treat the Reader snippet as plain text; do not inject it as HTML.

## Sundarkand Reader

Tables:
- `sundarkand_reader_sections`: managers can create/edit/delete; approved readers can read only `is_approved = true` sections.
- `sundarkand_reader_bookmarks`: a reader can read/write/delete only their own bookmarks.
- Do not seed scripture text or references from unverified sources. Publish only Mandal-approved content with source metadata.

## Music

Tables:
- `mandal_music_playlists`: Admin/Co-Admin manage; approved readers can read published playlists.
- `mandal_music_playlist_items`: access is inherited through the parent playlist; only active playlist items should be shown.
- Store YouTube video IDs, not arbitrary iframe HTML. Frontend must use the approved YouTube embed origin in CSP.

## Member Directory and Birthdays

- `mandal_directory_members` is manager-only for direct read/write; User role has no member-directory access.
- Birthday fields include `date_of_birth`, `birthday_sms_opt_in`, `birthday_sms_opt_in_at`, and `birthday_sms_consent_method`.
- SMS is disabled by default in `birthday_notification_settings`. Do not infer consent from a phone number or membership.
- Only explicit, timestamped opt-in with a recorded consent method can pass the backend SMS gate.
- Birthday scheduler runs hourly and uses the Mandal timezone/send hour. Default timezone is `Asia/Kolkata`, default send hour is 09:00.
- Admin/Co-Admin in-app reminders are separate from SMS.

### Brevo delivery callback
- Transactional SMS send includes a per-message `webUrl` callback to `/functions/v1/brevo-sms-status?token=<random-token>`.
- Callback validates the token hash stored server-side, then records Sent/Accepted/Delivered/Bounce/Rejected/Skip events.
- Callback is server-to-server only; do not call it from the frontend or expose webhook tokens.
- Brevo API key, sender and approved template ID must be stored as Supabase Edge Function secrets, never as Vite variables. India sender/DLT/template compliance and member consent must be completed before enabling SMS.

## Notifications and App Updates

- `mandal_notifications`: users can read/update only their own notifications; UI should filter unread/read status by `read_at`.
- `app_release_metadata`: Admin/Co-Admin manage releases; approved readers can read published update notices. Use `minimum_supported_version` and `is_mandatory` to determine whether an update prompt is optional or mandatory.

## Staging-only operational notes

- Current staging project is on the Supabase Free plan.
- Production Supabase and `main` branch must not be changed as part of this contract.
- No UPI donation, Seva/Duty Management, or Google Drive integration is in Version 2.0 scope.
