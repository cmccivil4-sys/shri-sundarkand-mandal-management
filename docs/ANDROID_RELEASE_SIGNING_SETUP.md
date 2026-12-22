# Android Release Signing Setup

The Android workflow builds a Debug APK on every configured run. It also builds and uploads a signed Release APK only after all four GitHub Actions repository secrets are configured.

## Required GitHub Actions secrets

Open the repository on GitHub, then go to **Settings → Secrets and variables → Actions → New repository secret**. Add these four secrets:

- `ANDROID_KEYSTORE_BASE64`: Base64 encoding of the release keystore file (.jks or .keystore).
- `ANDROID_KEYSTORE_PASSWORD`: Keystore password.
- `ANDROID_KEY_ALIAS`: The key alias inside the keystore.
- `ANDROID_KEY_PASSWORD`: Password for that key alias.

Do not put any of these values in source code, issues, pull requests, or chat. Keep a secure offline backup of the keystore and its passwords. Losing the keystore can prevent updates from being installed over an existing app.

## Keystore compatibility

For updates to install over an existing app, the signing certificate must match the certificate used for the already-installed APK. If the existing APK was a debug build, it is signed with a debug certificate. A new release keystore will not match it; the first release-signed install may require uninstalling the debug app, which can remove local app data. Confirm the existing APK signing certificate and back up any local data before switching. Do not uninstall the currently installed app until this is verified.

## Base64 encoding examples

PowerShell (Windows):
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\release-key.jks")) | Set-Clipboard
```

macOS/Linux:
```sh
base64 -w 0 release-key.jks
```

Create and securely back up the keystore before adding secrets. Never upload the keystore to the repository. Once all four secrets exist, the next workflow run will also upload `shri-sundarkand-mandal-signed-release-apk`.
