# Android APK build (Staging)

This branch builds a free installable Android debug APK using Capacitor 9.

- App package: `com.sundarkandmandal.hisabvyavasthapan`
- Backend: Staging Supabase project only
- Build workflow: `.github/workflows/android-staging-apk.yml`
- Trigger: pull request to `fix/program-delete-closed-lock`, push to this build branch, or manual workflow dispatch
- Output: `app-debug.apk` uploaded as a GitHub Actions artifact for 30 days

The APK is intended for internal testing and direct installation. A release-signed APK/AAB is a separate step and requires a protected signing key.
