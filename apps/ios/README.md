# Tolaria for iOS

[December 2026 handoff and remaining release checks](Parity/Handoff.md)

The development app uses SwiftUI for navigation, UIKit and TextKit for Markdown input, system pickers for Files, and PDFKit for previews. It runs on iPhone and iPad from iOS 17. See the [feature inventory](Parity/README.md) for what the shipping mobile app does, and [verification notes](Parity/Verification.md) for what has actually been exercised.

## Build a local copy

Start at the repository root on an Apple silicon Mac. The development setup uses Xcode 26.3, the iOS 26.2 SDK, XcodeGen 2.49.1, CMake, Git, and the repository's Node and pnpm versions. The main executable does not embed React Native. pnpm installs resources shared with the existing clients, including the offline formula and diagram libraries and emoji data.

```sh
pnpm install --frozen-lockfile
bash apps/ios/Packages/TolariaGit/build-libgit2.sh
(cd apps/ios && xcodegen generate)
open apps/ios/Tolaria.xcodeproj
```

The libgit2 step runs once per clean checkout. It checks the source revision, builds a static XCFramework, and verifies its slices. Set `CMAKE` to the CMake executable if it is outside your path. Keep the framework for subsequent builds. If upgrading an existing checkout, check the framework’s `Headers/module.modulemap` for `git2/sys/config.h`. If that header is missing, move the old `apps/ios/Packages/TolariaGit/CLibgit2.xcframework` aside and rerun the build script once. Regenerate the project after adding source files. The reviewed project definition lives in [project.yml](project.yml).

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

The first two suites run on macOS and use isolated temporary files. Use a disposable simulator for the UI suite. Keep a separate simulator for performance fixtures so their inventories cannot interfere with the starter-guides tests.

The two `SyncPreferenceTests` cases skip without an explicit offline fixture. Use a disposable Git vault with a local checkout, no credentials or network access, and a saved conflict so the scheduler stays paused. Disable analytics and crash reporting in that fixture. Set `TOLARIA_OFFLINE_SYNC_FIXTURE` on the **test runner** for the selected case.

- Use `1` with AutoGit on to verify a failed switch to manual mode. The test retries the write and relaunches in manual mode.
- Use `manual` with AutoGit off to verify an unavailable setting and an in-place reload. Leave valid settings on disk. The Debug app fails the first read only.

Both cases use Debug-only failure injection. For a packaged build, reproduce the actual file failure separately in a disposable container.

If scheme selection fails on an older runtime, use the direct target command above with `-target TolariaUITests` in place of `-target Tolaria`. The app and its UI runner must be built together. Save the XML below as `TolariaLocal.xctestrun` next to both apps under `$out/Products/Debug-iphonesimulator`. Run the following on an already booted, dedicated simulator. The manifest uses paths relative to the build products and the test host.

```sh
xcodebuild test-without-building \
  -xctestrun "$out/Products/Debug-iphonesimulator/TolariaLocal.xctestrun" \
  -destination "platform=iOS Simulator,id=${TOLARIA_QA_DEVICE:?}" \
  -parallel-testing-enabled NO -resultBundlePath "$out/UI.xcresult"
```

<details>
<summary>QA manifest for the local target</summary>

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>__xctestrun_metadata__</key><dict><key>FormatVersion</key><integer>2</integer></dict>
<key>TestConfigurations</key><array><dict>
<key>Name</key><string>QA</string>
<key>TestTargets</key><array><dict>
<key>BlueprintName</key><string>TolariaUITests</string>
<key>ProductModuleName</key><string>TolariaUITests</string>
<key>TestBundlePath</key><string>__TESTHOST__/PlugIns/TolariaUITests.xctest</string>
<key>TestHostPath</key><string>__TESTROOT__/TolariaUITests-Runner.app</string>
<key>TestHostBundleIdentifier</key><string>md.tolaria.mobile.swift.dev.uitests.xctrunner</string>
<key>UITargetAppPath</key><string>__TESTROOT__/Tolaria.app</string>
<key>UITargetAppBundleIdentifier</key><string>md.tolaria.mobile.swift.dev</string>
<key>DependentProductPaths</key><array><string>__TESTROOT__/Tolaria.app</string><string>__TESTROOT__/TolariaUITests-Runner.app/PlugIns/TolariaUITests.xctest</string></array>
<key>IsUITestBundle</key><true/>
<key>IsXCTRunnerHostedTestBundle</key><true/>
<key>TestLanguage</key><string>en</string><key>TestRegion</key><string>US</string>
</dict></array></dict></array></dict></plist>
```

</details>

On Xcode 27.1 with the iOS 27.0 simulator, the direct-target runner can stop before the first test with `Library not loaded: @rpath/XCTest.framework/XCTest`. For that failure, add the simulator developer libraries to the test host in a **local copy** of the manifest. Keep any existing fixture variables. This change only applies to the test runner.

```sh
platform="$(xcrun --sdk iphonesimulator --show-sdk-platform-path)/Developer"
python3 - "$out/Products/Debug-iphonesimulator" "$platform" <<'PY'
import pathlib, plistlib, sys
products = pathlib.Path(sys.argv[1])
developer = sys.argv[2]
run = plistlib.loads((products / "TolariaLocal.xctestrun").read_bytes())
target = run["TestConfigurations"][0]["TestTargets"][0]
env = target.setdefault("TestingEnvironmentVariables", {})
env["DYLD_FRAMEWORK_PATH"] = f"{developer}/Library/Frameworks:{developer}/Library/PrivateFrameworks"
env["DYLD_LIBRARY_PATH"] = f"{developer}/usr/lib"
(products / "Tolaria27.xctestrun").write_bytes(plistlib.dumps(run))
PY
```

Run the same `test-without-building` command with `Tolaria27.xctestrun` and a fresh result bundle path.

The Debug build accepts `TOLARIA_MOTION_FRAME_PROBE=1` together with a short, filesystem-safe `TOLARIA_MOTION_BUILD_ID`. Copy the newest `tmp/tolaria-motion-*.log` from the app data container after each recorded scenario. The display link samples mounted views and logs geometry and timing without note identifiers or content. Set `TOLARIA_PREPARATION_DELAY_MS` to a value from 1 to 30000 to test selection during a delayed cold start after a cache has been written. Set `TOLARIA_READ_DELAY_MS` from 1 to 30000 to delay individual note reads. Set `TOLARIA_FAIL_FIRST_FLAG_WRITE=1` to interrupt the first row flag write during snapshot validation. The delays, simulated failure and frame recording are absent from Release.

### Testing Escape with a hardware key event

On an isolated simulator with the development build installed, open a disposable vault that starts in Inbox. The [Escape check](Tests/Keyboard/CheckEscape.swift) sends Command–O, types a query, presses Escape once and verifies that the search field has gone and Inbox is visible. It checks for Project Dashboard in the results and repeats with Command–K and Command–P, looking for Go to Archived in the palette and Project Dashboard in Quick Open. The check compares the foreground process with the simulator launch receipt before typing. Use AXe on macOS, with a freshly booted simulator if a previous XCTest session left the accessibility tree empty.

```sh
export MOBILE_QA_SIMULATOR_UDID="${TOLARIA_QA_DEVICE:?}"
export MOBILE_QA_AXE_PATH="$(command -v axe)"
swift apps/ios/Tests/Keyboard/CheckEscape.swift
```

XCTest on the 18.6 simulator can leave the search text untouched when it synthesizes Escape. This separate check sends HID key 41. Run [SearchKeyTests](UITests/SearchKeyTests.swift) with the starter Project and Project Dashboard notes to check touch cancellation, query changes, arrows, Return and Command–Period. The hardware event check covers the simulator. A physical keyboard still needs a device run.

### Testing vault links after an import

`VaultLinkTests` opens the Editor guide in the starter vault by default. It checks the destination's heading and the vault shown after a fresh launch. To exercise legacy import and backup recovery, run this test alone in a new disposable simulator with the development app installed. Seed the app's Documents folder before first launch and pass `TOLARIA_LINK_FIXTURE` to the UI test runner under `EnvironmentVariables` in the test manifest.

| Fixture | Initial data | Expected result |
| --- | --- | --- |
| `legacy` | A `Tolaria Vault/Journal/Field notes.md` note headed “Legacy field journal”. Use `{"vaults":[],"activeId":null}` for `.tolaria-mobile-config/git-vaults.json`. | The local directory is registered in place. The link opens the journal and the active vault is Tolaria Vault on relaunch. |
| `backup` | An unreadable primary catalog with a valid `git-vaults.json.backup`. Two local vaults contain the same relative path `Journal/Field notes.md`. Start in the first. Name the second Home, give it alias `personal` and use the heading “Personal field journal” in that copy. | A link to `tolaria://personal/Journal/Field%20notes.md` opens the second document. The next launch selects Home. |

Hash all notes and attachments before first launch and after reopening. Parse the resulting catalog with `parseManagedGitVaultCatalog` from the mobile client. Check the original directories, aliases, active selection and absence of an extra starter. See the [signed upgrade plan](Parity/SignedUpgrade.md) for the checks that need real entitlements.

## Distribution boundary

This project has a separate development identity. Expo updates cannot distribute the native executable. A production transition requires a signed build with the approved identity, verified Keychain and sandbox continuity, and a migration rehearsal with backed-up disposable data. Keep production credentials and private vaults out of simulator runs.
