# Android release builds

Android release builds run on EAS Build from `apps/mobile/eas.json`.

| Profile | Command (from `apps/mobile`) | Output | Application ID |
| --- | --- | --- | --- |
| `preview` | `npx eas-cli build --platform android --profile preview --non-interactive` | installable `.apk` (internal testers, BrowserStack) | `md.tolaria.mobile` |
| `production` | `npx eas-cli build --platform android --profile production --non-interactive` | Play-ready `.aab` | `md.tolaria.mobile` |
| `development` | `npx eas-cli build --platform android --profile development --non-interactive` | debug `.apk` | `com.tolaria.mobile.dev` |

`EXPO_TOKEN` must hold a token for the `refactoring` Expo account. EAS keeps the Android upload keystore
(EAS-managed credentials). Do not commit a keystore, a password or a token.

## Rules

- The release profiles set `TOLARIA_BUILD_PROFILE` to `android-preview` or `android-production`.
  `app.config.js` then sets the package `md.tolaria.mobile` and blocks
  `android.permission.SYSTEM_ALERT_WINDOW`. The iOS configuration does not change.
- Local development builds keep `com.tolaria.mobile.dev`. The `ota-validation` profile keeps
  `md.tolaria.mobile.ota_validation`.
- Android OTA updates are off for these profiles (no Android update channel yet).
- pnpm is pinned to 10.34.6 on EAS: the EAS default pnpm 11 rejects `pnpm.overrides`.
- Sentry source-map upload is off on EAS until the build has a Sentry auth token.

## versionCode rule

`eas.json` uses `"appVersionSource": "remote"` and `"autoIncrement": true` on `preview` and `production`.
EAS stores the Android `versionCode` on its servers and adds 1 for every release build, so each upload has
a higher `versionCode` than the one before (Google Play rejects equal or lower values). The user-facing
`version` stays in `app.json`.

Why: this is the rule in Expo's "App version management" guide, and it is what Expo apps that ship to
Google Play from EAS use (for example Bluesky `social-app`, which sets `appVersionSource: remote`
with `autoIncrement`). A committed counter needs a commit per build and conflicts between parallel
builds; a timestamp rule can collide inside the same minute and runs out of the 2100000000 limit sooner.
Read the current value with `npx eas-cli build:version:get --platform android`.
