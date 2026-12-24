---
type: ADR
id: "0333"
title: "Android release builds use EAS with a permanent application ID"
status: active
date: 2026-12-14
Platform: mobile
---

## Context

Android needs installable preview builds and Play-ready production builds with a stable application identity. Development and OTA-validation builds already use separate identities, and the iOS distribution identity is documented in [ADR 0227](0227-mobile-ios-distribution-identity.md). Android release configuration must not change iOS settings or alter the iOS OTA runtime fingerprint.

Google Play requires every uploaded Android build to have a `versionCode` higher than the previous upload. Release credentials must also remain out of the repository.

## Decision

**Build Android releases on EAS from `apps/mobile/eas.json`.** The `preview` profile produces an APK and `production` produces a Play-ready AAB; the Android release profiles use `md.tolaria.mobile`, block `android.permission.SYSTEM_ALERT_WINDOW`, and leave iOS configuration unchanged. Development remains `com.tolaria.mobile.dev`, while `ota-validation` remains `md.tolaria.mobile.ota_validation`.

EAS owns the Android `versionCode` and increments it remotely for each release build using `appVersionSource: "remote"` and `autoIncrement: true`. EAS also manages the Android upload keystore. Android-only build inputs, including `eas.json`, stay out of the iOS OTA runtime fingerprint.

**Update (2026-12-24, TOL-617):** Android OTA updates are enabled for these release profiles. `preview` reads the `alpha` channel and `production` reads `stable` (also named as `channel` in `eas.json`), and CI publishes and promotes Android updates as described in [ADR 0247](0247-automatic-alpha-manual-stable-mobile-ota.md). Enabling updates changes the Android runtime fingerprint, so the first OTA-capable Android build must be installed and accepted before Android updates publish.

## Alternatives considered

- **A committed `versionCode` counter**: Simple to inspect in source control, but every build requires a commit and concurrent builds can conflict over the next value.
- **A timestamp-based `versionCode`**: Avoids a shared counter, but timestamps can collide and consume the permitted numeric range more quickly.
- **A local Gradle release build**: Avoids EAS Build, but shifts release build setup and credential handling to local machines rather than using the configured EAS release profiles and managed keystore.
- **EAS-managed remote versioning (chosen)**: Serializes the version counter with the EAS build service, so each release build receives an incremented value without a source commit. The tradeoff is that release version state and the upload keystore are managed in EAS.

## Consequences

Preview and production Android artifacts share a permanent install identity and can be uploaded without maintaining a version counter in Git. Development and OTA-validation installations remain distinct. The Android package and permission policy do not leak into iOS configuration or its OTA fingerprint.

Release builds depend on the Refactoring Expo account, its EAS-managed credentials, and EAS's remote version state. Android updates reach installed builds through the alpha and stable OTA channels once their runtime is accepted (see the update above). The current operational steps and profile commands are documented in [Android release builds](../ANDROID-RELEASE.md).
