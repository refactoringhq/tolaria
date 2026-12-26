# Tolaria for iOS

The development app uses SwiftUI for navigation, UIKit and TextKit for Markdown input, system pickers for Files, and PDFKit for previews. It runs on iPhone and iPad from iOS 17. See the [feature inventory](Parity/README.md) for what the shipping mobile app does, and [verification notes](Parity/Verification.md) for what has actually been exercised.

## Build a local copy

Start at the repository root on an Apple silicon Mac. The development setup uses Xcode 26.3, the iOS 26.2 SDK, XcodeGen 2.49.1, CMake, Git, and the repository's Node and pnpm versions. The main executable does not embed React Native. pnpm installs resources shared with the existing clients, including the offline formula and diagram libraries and emoji data.

```sh
pnpm install --frozen-lockfile
bash apps/ios/Packages/TolariaGit/build-libgit2.sh
(cd apps/ios && xcodegen generate)
open apps/ios/Tolaria.xcodeproj
```

The libgit2 step runs once per clean checkout. It checks the source revision, builds a static XCFramework, and verifies its slices. Set `CMAKE` to the CMake executable if it is outside your path. Keep the existing framework for subsequent builds. Regenerate the project after adding source files. The reviewed project definition lives in [project.yml](project.yml).

Select the Tolaria scheme and an owned disposable simulator. This target uses `md.tolaria.mobile.swift.dev` and writes to its own sandbox. Avoid installing it beside an app handling the same `tolaria` URL scheme on a personal device. Use only disposable folders and repositories when checking sync.

### Using the 18.6 simulator with Xcode 26.3

The simulator runtime and the SDK serve different purposes. When the scheme reports an ineligible destination, an arm64 simulator build can still be installed on a booted iOS 18.6 simulator with the direct target command below. Supply its UDID as `TOLARIA_QA_DEVICE`. The installed binary uses the controls and presentation available on the running OS.

```sh
out="$(mktemp -d)"
xcodebuild -project apps/ios/Tolaria.xcodeproj -target Tolaria \
  -configuration Debug -sdk iphonesimulator -jobs 3 \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=YES EXCLUDED_SOURCE_FILE_NAMES=Icons.xcassets \
  SYMROOT="$out/Products" OBJROOT="$out/Intermediates.noindex" build
xcrun simctl install "${TOLARIA_QA_DEVICE:?}" "$out/Products/Debug-iphonesimulator/Tolaria.app"
xcrun simctl launch "$TOLARIA_QA_DEVICE" md.tolaria.mobile.swift.dev
```

The runtime workaround excludes the app icons because the asset compiler looks for a matching simulator runtime. Use the complete icon catalog for normal builds. Check the iOS 26 appearance on an iOS 26 runtime or device.

### Crash reporting configuration

The default configuration leaves the crash SDK out. To compile with the shared native crash driver and the pinned Sentry dependency, use a separate generated project with `(cd apps/ios && xcodegen generate --spec reporting.yml)`. Crash reporting also requires consent and release configuration. Regenerate from `project.yml` to return to the default development build.

## Tests

```sh
swift test --package-path apps
swift test --package-path apps/ios/Packages/TolariaGit
xcodebuild -project apps/ios/Tolaria.xcodeproj -scheme Tolaria \
  -destination "id=${TOLARIA_QA_DEVICE:?}" -parallel-testing-enabled NO test
```

The first two suites run on macOS and use isolated temporary files. The UI suite requires an eligible Xcode destination and a fresh disposable install. Keep a separate simulator for performance fixtures so their inventories cannot interfere with the starter-guides tests.

The Debug build accepts `TOLARIA_MOTION_FRAME_PROBE=1` together with a short, filesystem-safe `TOLARIA_MOTION_BUILD_ID`. Copy the newest `tmp/tolaria-motion-*.log` from the app data container after each recorded scenario. The display link samples mounted views and logs geometry and timing without note identifiers or content. Set `TOLARIA_PREPARATION_DELAY_MS` to a value from 1 to 30000 to test selection during a delayed cold start after a cache has been written. The delay and recording are absent from Release.

## Distribution boundary

This project has a separate development identity. Expo updates cannot distribute the native executable. A production transition requires a signed build with the approved identity, verified Keychain and sandbox continuity, and a migration rehearsal with backed-up disposable data. Keep production credentials and private vaults out of simulator runs.
