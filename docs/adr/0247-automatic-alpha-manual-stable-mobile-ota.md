# ADR-0247: Automatic Alpha and Manual Stable Mobile OTA

Platform: mobile

Date: 2026-10-19. Status: accepted.

Supersedes the delivery-trigger and channel-use portions of ADR 0245; its native
compatibility, launch safety, source-map, data-safety and acceptance rules remain.

## Decision

Every main push enters the normal CircleCI quality workflow. After frontend,
Rust, smoke, performance and mobile checks pass, publish alpha automatically.
Use the push base revision so a multi-commit push includes every changed input.
Skip desktop-only changes without requiring mobile credentials or a native target.
Serialize automatic alpha publication so a slower older pipeline cannot replace a
newer update. Other branches and tags cannot use the automatic publisher.

Stable is never an automatic consequence of main or a desktop release tag. Start
the explicit `publish-mobile-ota` pipeline on main with `mobile-ota-channel=stable`
and an exact `mobile-ota-group` UUID from the tested alpha update. The workflow
requires its quality jobs and an operator approval. Verify that the group contains
an ordinary alpha iOS artifact for the accepted stable runtime, then use EAS
`update:republish --group ... --destination-channel stable --platform ios`.
Do not rebuild from current main or repoint stable at the moving alpha branch.
Source maps already processed for alpha remain associated with the same bytecode
and debug IDs. No new private credentials enter command arguments or logs.

Both OTA channels may have TestFlight builds, assigned to corresponding tester
groups. A build's native channel, not its TestFlight group, controls OTA selection.
Stable can subsequently serve a compatible store build. Republishing preserves
the alpha bundle's compiled environment; actual OTA channel metadata identifies
the destination. Channel-specific behavior must not rely on changing compiled
environment variables during promotion.

## Operational Configuration

The restricted `tolaria-release` context supplies publishing credentials plus
`TOLARIA_ACCEPTED_ALPHA_RUNTIME`, `TOLARIA_ACCEPTED_ALPHA_BUILD_NUMBER` and
`TOLARIA_ACCEPTED_STABLE_RUNTIME`. Set these only after the matching native binary
is accepted; never infer acceptance from a successful JavaScript export. Explicit
manual pipeline runtime/build parameters remain available for isolated acceptance.
Missing or incompatible targets fail closed on mobile changes. Android remains
blocked until its own native-runtime and OTA acceptance is complete (superseded
on 2026-12-24 by the Android section below).

## Android (2026-12-24, TOL-617)

Android receives OTA updates on alpha and stable through the same flow. The
publisher and the promotion take an explicit platform (`ios` or `android`); iOS
behavior, its CircleCI job name, its alpha base cache and its runtime fingerprint
stay unchanged.

- Main runs `publish-mobile-alpha` (iOS) and `publish-mobile-alpha-android` beside
  each other after the same gates. Neither requires the other, and each keeps its
  own last published alpha base, so a missing or incompatible runtime on one
  platform fails only that platform's job.
- The Android `preview` build reads the `alpha` channel and the Android
  `production` build reads `stable`, with the iOS launch rules (download on load,
  apply on the next cold launch, embedded fallback, anti-bricking on). The app's
  update runtime is shared, so no reload happens during editing on either platform.
- `tolaria-release` holds `TOLARIA_ACCEPTED_ANDROID_ALPHA_RUNTIME` and
  `TOLARIA_ACCEPTED_ANDROID_STABLE_RUNTIME`, separate from the iOS values. Set them
  only from an installed, accepted Android build. Android has no build number to pin:
  EAS owns the `versionCode` (ADR 0333).
- Until the first Android runtime is accepted, the Android job reports that Android
  is waiting and publishes nothing, without moving its alpha base, so main stays
  green and the first accepted runtime receives every change since. Once a runtime is
  set, a mismatch fails the Android job closed, like iOS.
- Stable promotion for Android starts the same `publish-mobile-ota` pipeline with
  `mobile-ota-platform=android`; it republishes only the group's single Android
  alpha update (`--platform android`) and rejects a wrong platform, runtime, branch
  or rollback.
- The Android channel mapping lives in `app.config.js`, not `updates.config.js`,
  because Expo hashes `updates.config.js` into every platform's runtime fingerprint.

Shipping this configuration on the foundation branch does not activate main CI
or establish release readiness. Native checks, coverage, signing, security gates,
CI credentials and end-to-end remote publication remain separate release evidence.

## Verification

Behavioral tests cover main-only automatic alpha, quality prerequisites, branch
and tag isolation, unchanged desktop inputs, strict source-map ordering, explicit
stable group selection, malformed responses, wrong branch/platform/runtime and
rollback rejection. Validate and expand the actual CircleCI configuration before
commit. No user vault is opened or changed to test this CI-only behavior.

## References

- [Expo deployment and promotion](https://docs.expo.dev/eas-update/deployment/)
- [Expo CLI republish command](https://docs.expo.dev/eas/cli/)
- [Apple TestFlight groups](https://developer.apple.com/testflight/)
