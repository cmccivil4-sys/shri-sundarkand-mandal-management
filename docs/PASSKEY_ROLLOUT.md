# Passkey Rollout Plan

**Status: Prepared; not enabled in Supabase or the app.** Passkeys are an experimental Supabase Auth feature. Keep the current email/password and OTP/recovery flows available until passkey sign-in has been tested successfully.

## Current application facts

- Frontend: React + Vite + Capacitor Android.
- Supabase JS: `@supabase/supabase-js ^2.119.0`, which meets the documented minimum version for passkeys.
- Production Supabase project: `xhvjjkhfpghsszxddoli`.
- Staging Supabase project: `huxatfgikzdqptxpxbal`.
- The production Android workflow builds a debug APK and conditionally builds a signed release APK when all four Android signing secrets are present.
- No stable production web origin or confirmed release signing certificate fingerprint is recorded in this repository.

## Required decisions and configuration

1. Choose and control a permanent HTTPS web domain for the app, if browser-based passkey registration/sign-in is required.
2. Choose a stable WebAuthn relying-party ID (bare domain only; no scheme, port, or path). It must match the production origin hierarchy. Do not use a temporary preview URL.
3. For Android native passkeys, obtain the SHA-256 fingerprint of the exact release signing certificate and configure the corresponding Android app origin in Supabase. Keep the same release signing identity for future updates.
4. Configure Supabase Authentication → Passkeys with:
   - Display name: `Shri Sundarkand Mandal Urjanagar`
   - Relying-party ID: approved permanent domain
   - Relying-party origins: approved HTTPS web origins and the exact Android signing-certificate app origin, if native Android support is implemented.
5. Enable passkeys separately in staging first. Validate registration, discoverable sign-in, credential listing/deletion, account approval behavior, and fallback to the existing email/password/OTP process.
6. Only after staging passes, configure production with the identical RP ID/origin policy and deploy the app implementation.

## Implementation constraints

- Supabase documents passkeys as experimental; APIs may change.
- Supabase JS requires explicit client opt-in using `auth.experimental.passkey: true`.
- Registration requires an existing signed-in, confirmed, non-anonymous user.
- Passkeys are cryptographically bound to the relying-party ID. Changing it later invalidates all previously registered passkeys.
- Capacitor Android is not equivalent to a normal HTTPS browser origin. Native Android support needs a compatible Android Credential Manager/passkey integration and the release signing certificate's Android app origin; do not assume browser `navigator.credentials` will work in every WebView.
- Never enable passkeys for production until the exact domain and release signing identity are confirmed.
- Do not remove existing sign-in, OTP, password recovery, or admin account recovery options.

## Rollout verification checklist

- [ ] Permanent domain and RP ID approved.
- [ ] Production release signing certificate SHA-256 fingerprint confirmed.
- [ ] Staging Supabase passkey configuration enabled.
- [ ] Staging client opt-in and UI implementation deployed.
- [ ] Existing two admin accounts tested without creating extra test accounts.
- [ ] Passkey enrollment and sign-in verified on supported Android devices.
- [ ] Email/password and OTP fallback verified.
- [ ] Admin/member role authorization and approval gate verified after passkey sign-in.
- [ ] Production configuration and rollout approved.
