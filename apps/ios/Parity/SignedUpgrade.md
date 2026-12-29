# Moving an installed iOS client to Swift

This is a proposed cutover and recovery test for [V01, V31 and V32](Storage.md). The Swift target currently has a development identity. The separate USB preview uses development signing. The public beta and live update service remain unchanged.

## Keep the two delivery paths distinct

| What the user can do | Development Swift app | Proposed signed Swift client |
| --- | --- | --- |
| Select Stable or Alpha | Save the preference outside the vault. Default to Stable. | Retain that preference across upgrades. Offer an eligible signed build only after the release service can establish its identity and availability. |
| See what is running | Display the version, build, operating system and development status. | Display the channel and distribution attached to the installed build, even when a different channel is selected. |
| Check for an update | Explain that delivery is unavailable. | Show the last successful check for the selected channel. Keep the last confirmed value on timeout, offline response, malformed data or a rejected rollback. |
| Install | Install the local Simulator archive in a disposable container. | Seek explicit confirmation, finish saving and hand off to the signed distribution system. Verify the installed identity on the next launch. A link opening successfully only records a handoff. |

The existing [Alpha publication and Stable promotion](../../../docs/adr/0247-automatic-alpha-manual-stable-mobile-ota.md) and [runtime checks](../../../docs/adr/0263-mobile-release-channel-compatible-fingerprints.md) continue serving compatible React Native binaries. The current public beta invitation gives no evidence that a Swift binary is available or eligible. The desktop feed cannot serve as the iOS build inventory.

## Native iOS release checks

The Swift client can check an eligible distribution on launch, on a foreground return after a minute, after a saved channel change and from Settings. The service and distribution configuration are pending. Development and preview installations make no request. The Debug simulator scenario `TOLARIA_RELEASE_SCENARIO=interrupted` tests the controls with a simulated response and a failed handoff. It cannot open a store.

### Release configuration

The signed app bundle supplies `md.tolaria.mobile`, the installed version and build, `TOLARIA_RELEASE_CHANNEL` (`stable` or `alpha`), `TOLARIA_DISTRIBUTION` (`testflight` or `store`) and `TOLARIA_UPDATE_PUBLIC_KEY` (the base64 representation of the raw Ed25519 public key). A store build also needs `TOLARIA_STORE_ID`, its numeric Apple listing ID. A TestFlight build uses the single Tolaria Beta invitation already linked from the project README. No private signing material belongs in the app, repository or release response.

The proposed release service must expose an HTTPS GET at `https://tolaria.md/ios/updates/v1/{distribution}/{channel}.json`. A successful response must have HTTP status 200, media type `application/json` and at most 16 KiB. Redirects are rejected. Its two JSON fields are `payload` and `signature`, both base64-encoded byte strings. The signature covers the original payload bytes. The client verifies them with [CryptoKit](https://developer.apple.com/documentation/cryptokit/curve25519/signing/publickey/isvalidsignature%28_%3Afor%3A%29) before decoding the inner JSON.

| Payload field | Required value |
| --- | --- |
| `app`, `platform`, `runtime` | `md.tolaria.mobile`, `ios`, `swift-1` |
| `distribution`, `channel` | The installed distribution and the user's selected channel |
| `embeddedChannel` | Channel embedded in the promoted binary. A Stable promotion can retain the tested Alpha identity. |
| `release` | Object with a numeric dotted `version` string and an integer `build` from 1 through 9999 |
| `destination` | Exact TestFlight invitation or App Store listing from the installed configuration |
| `minimumOS` | Numeric dotted minimum iOS version |
| `issued`, `expires` | Unix seconds with a positive validity interval of at most 24 hours |
| `available` | Boolean reflecting current availability and approval for this distribution and channel |

Every publication or withdrawal needs a new, increasing issue time. Serve a signed withdrawal when a build becomes unavailable. Consult the actual distribution system before publication and check that the destination really offers the recorded build. A static beta invitation by itself cannot establish eligibility. The service must refresh the signed response before expiry. Hold publication when eligibility cannot be verified.

### Handoff checks

The client saves the last successful check for each distribution and channel outside the vault. Errors clear any actionable offer. Signed withdrawals prevent replay of the withdrawn listing even after relaunch. If only the installed OS is too old, upgrading iOS can make that same listing eligible. Before handing off, the app checks the selected offer again, drains pending work through the existing save path and verifies the active context. A successful [open](https://developer.apple.com/documentation/uikit/uiapplication/open(_:options:completionhandler:)) records the requested build. The next launch compares the actual installed version, build, distribution and embedded channel with that request. An unchanged binary leaves the request pending. An unexpected new binary is recorded as a mismatch.

## Distribution proposal

1. Keep development isolated under `md.tolaria.mobile.swift.dev`. For an approved release candidate, prepare the [distribution identity](../../../docs/adr/0227-mobile-ios-distribution-identity.md) with the existing team, `md.tolaria.mobile` and a build number in 1–9999 higher than the last upload for that version. Verify signed capabilities, file sharing, keychain access groups, URL handling, icons, app privacy declarations and symbol upload before replacing a disposable previous installation.
2. Keep the [single external Tolaria Beta group](../../../docs/adr/0272-mobile-settings-ota-channel-selection.md). Test the exact approved archive through TestFlight. Record version, build, commit, distribution, runtime compatibility, artifact digest and dSYM identities. After explicit approval, promote only the tested build, preserving its embedded identity. Verify the actual installed distribution and running channel separately on the release path.
3. Before enabling automatic checks, define the source of eligible iOS builds in the release pipeline. Require the exact app identity, platform, channel, version, build, minimum OS, data compatibility and the approved destination. Treat a version mismatch, unavailable build or unexpected destination as a failed check. Exercise revoked and older candidates. Never silently change update origin or write to a vault on a channel switch.
4. For a confirmed handoff, wait for outstanding settings writes, stop admitting edits and finish input composition. Use the existing `Workspace.perform` and editor flush path, then require a successful throwing `MobileState.persistHistory()`. Recheck the selected channel and active vault before the handoff. A failed operation must keep the original editor and contents available for retry. Test typing from an external keyboard, an open property editor, a disk-full error, a save conflict, cancellation and an unavailable destination.

## Rehearse the save step locally

Run `UpdateRecoveryTests` in the Debug simulator scheme on a disposable phone or tablet. Only the test launch enables `TOLARIA_REHEARSE_UPDATE`. The rehearsal delays autosave and makes the first editor write fail with an out-of-space error. Cancel the first confirmation. After the failure, return to the draft, keep typing and retry. The destination deliberately throws an offline error. Reopen the app with the rehearsal off and compare the entire note.

The app calls `Workspace.confirmUpdate` after explicit confirmation. It refuses overlapping work, unsent commit messages, conflict reviews and draft panels. The ordinary editor save runs with editing suspended. `UpdateHandoff` waits for queued settings and sync writes and verifies the history on disk. Leaving Settings or the foreground invalidates the request. The app checks the editor, vault and channel again immediately before opening the destination. The production Settings screen has no eligible destination yet.

## Prepare vault preferences before switching clients

The existing mobile app uses a hash of the full vault URL for each settings filename. iOS can move the app container during installation. A valid catalog then identifies the vault while leaving its former settings filename unknown.

1. Test the preparatory React Native change on an approved build that includes the Apple workspace module. Launch that client **before** installing Swift. Verify a successful catalog read or write records the current vault IDs, relative directories and numeric home prefix in `Documents/.tolaria-mobile-config/list-settings-homes-v1`. Its recovery journal is separate from the preference files. This change is on the development branch only.
2. Keep a local vault active and leave a Git vault unopened. Set different list fields and note widths for each vault. Save both original files and a manifest of the notes. Upgrade while preserving the container contents, then launch Swift.
3. Check that the selected vault uses the original fields. Open the other vault after a second container change. Compare the original and restored settings byte for byte, including unknown fields. Edit one setting and relaunch. Check that the new choice persists, the previous installation's files are intact and no vault content changed.
4. Repeat with a damaged record, conflicting files and an interrupted write. A damaged record that could refer to a surviving file must prevent writing defaults for that vault until repaired. A current or already registered file keeps its association. Rehearse restoring the original client with the backup and check its actual preferences.

### Recover settings after skipping preparation

Someone who skips the preparatory update may have neither a record nor a Swift association after a move. A lone leftover filename cannot identify its owner. Keep the original file and leave the vault on its defaults until the user chooses a copy.

1. Install the original client with Desk and Travel. Use different Inbox fields and note widths. Keep the Git vault offline. Record both original settings and the two notes. Skip the preparatory build and move the container by installing Swift.
2. Open Settings in Desk before changing its defaults. Open **Recover vault settings**. Compare the Inbox fields, All Notes fields, width, file visibility and property display modes. Back out once and check that neither file was assigned.
3. Choose **Copy settings to Desk** on the correct set. Verify the destination width, then relaunch and compare the Inbox fields. Check that the selected copy matches the original bytes and that both source files, notes and Git checkout stayed unchanged. Repeat after another container move.
4. Run `LegacyPreferenceRecoveryTests` for Undo and Redo, a stale choice, a vault change, invalid files, a damaged history and reserved filenames. A vault with existing settings must never offer replacement through this path.

Only unassigned regular files with canonical Expo names, at most 1 MiB and containing recognizable display settings are eligible. Identical sets appear once. The picker cannot verify the original owner. The copy goes through the normal preference journal and emits `mobile_vault_preferences_recovered` on success with no vault, file or field data.

### Return through a compatible React Native client

The original client looks up preferences by the current vault URL alone. A **recovery build** must include the [catalog preparation](../../mobile/src/workspace/git/vaultSettingsOrigin.native.ts), [verified index lookup](../../mobile/src/workspace/git/vaultSettingsRollback.ts) and [file access checks](../../mobile/src/workspace/expoWorkspaceFileSystem.ts). These changes are on the development branch. Reinstalling an older unmodified binary cannot provide them.

1. Prepare Desk and Travel, then open both in Swift. Remove one list field in Travel. Leave Desk unopened after the next container move. Preserve both settings files and the Swift index. Use an unknown field, an emoji and a large integer to detect reserialization.
2. Install the recovery client over Swift. Before selecting Desk, compare both current preference files against the saved bytes and check the new index with the filenames Expo actually uses. Reopen both vaults and verify their visible fields. Reinstall Swift and check the same choices again.
3. Interrupt the copy or simulate a full disk. Reading a confirmed source remains possible. Refuse changes to unresolved settings until a successful retry. A damaged file in an inactive vault should leave its binding available for repair while other vaults recover. Never resolve a conflict by replacing a different current file.
4. Test an unchanged container with a registered historical directory URL lacking the final slash. Read and save using that registered filename. Creating a second variant would prevent Swift from choosing a file. The [regression cases](../../mobile/src/workspace/git/vaultSettingsRollback.test.ts) exercise these paths.
5. For GitHub App sessions created in Swift, [githubAuth.ts](../../mobile/src/workspace/git/githubAuth.ts) now retains the GitHub App client ID and `provider: 'github-app'` across token refresh during rollback (covered by [githubAuth.test.ts](../../mobile/src/workspace/git/githubAuth.test.ts)).

A valid Swift index is necessary for this recovery path. It cannot infer ownership after an unprepared move or fix a window that never starts React Native. Keep the signed checks and the separate window test below.

### Installation preferences on return

1. In Swift, turn automatic filename changes off. Return to the compatible React Native client, change the theme, then reopen Swift. Verify the theme changed and the filename preference stayed off. Edit the first heading of a disposable note and compare its path before and after a cold launch.
2. With test data and network delivery disabled, prepare a backup containing the dark theme, automatic naming off, AutoGit on, both telemetry choices on and Alpha selected. Simulate an interrupted settings write with a missing or damaged primary. Reopen each client separately from the same fixture.
3. Expect the dark theme and disabled renaming to survive. Analytics, crash reporting and AutoGit must remain off, and the channel must be Stable. Compare the backup bytes before and after reading. A failed file move must report a failed save.

The [Swift settings tests](../Tests/TolariaCoreTests/MobilePreferencesTests.swift) and [React Native storage tests](../../mobile/src/settings/mobileSettingsStorage.test.ts) exercise recovery rules. The signed handoff, actual file-provider interruptions and delivery checks remain open.

### Retry a failed settings import on a simulator

Use two disposable vaults with different list fields and default widths. Keep the Git vault offline and turn off automatic sync. For the opt-in [recovery tests](../UITests/VaultPreferencesRecoveryTests.swift), start in a local Inbox containing Plans.md. Preserve a matching Expo preference file, truncate its test origin record and set `TOLARIA_UNREADABLE_PREFERENCES=1` on the test runner.

1. Launch the Swift client. Retry while the record is still damaged. Check that the error returns and Done leads to the list.
2. Open Customize list, Settings and Properties. Each should offer Retry. The affected controls must not suggest that the original fields were empty or the default width was Normal. Leave unrelated settings and notes accessible.
3. For a live repair check, replace only the damaged record with the exact original from the fixture while the alert or sheet is visible. Tap Retry. Check the original list fields and width again on relaunch. Compare both notes, the original settings files, unknown fields, the selected vault and Git HEAD. Verify the current preference filename with the React Native filename function using the container URL from this installation.
4. Switch to the previously unopened vault. Change its list fields and restart. Read both configurations with the React Native parser and confirm only the chosen fields changed.

This exercises relocation and a read retry. Keep the signed installation and rollback checks below open until the two installed clients have been tested.

## Rehearse on disposable signed installations

Use one phone and one iPad with backed-up test data. Save a manifest for each run with checksums, active vault, counts, preference values, expected link targets, pending changes, branch and conflict state. Keep secrets and personal notes out of the evidence.

| Starting state | Required observation on first launch, relaunch and return to the previous client |
| --- | --- |
| Fresh install, explicit empty vault list, removed vault with its folder left on disk | Only a fresh install offers the starter automatically. A forgotten vault stays absent. |
| Single legacy local directory, custom label, valid and stale Git selections | The existing directory and links still resolve. A valid selection wins. A stale selection must allow the imported local vault to open. |
| Corrupt primary, valid backup, incomplete pending file, unreadable note | Recovery preserves the last usable copy. Repair and retry do not duplicate notes or replace a registered vault with a starter. |
| A linked Files folder and its cache | Reuse the bookmark when allowed. Revocation leads to reconnect without destructive publication. Test external edits, conflicts and provider cancellation while offline. |
| Authenticated private Git checkout with ignored files, unpublished work and a conflict | Confirm the expected keychain session, branch and local-only exclusions. Validate recovery before any network operation. Review, resolve and push only to a disposable remote. |
| Unsaved composition, pending write and interrupted bulk change | Complete each accepted write once. Reconcile title, selection, links and attachment bytes after an offline restart. Compare files after Undo and Redo. |
| A tester who selected Alpha while running a Stable build | Confirm preference, installed identity, last successful check and eligible destination separately. Verify consent and diagnostic symbolication against the test build. |

## Check the iPad window after rollback

**Hold the switch to Swift until an ordinary return opens the editor and restores the list fields.** In an iPad Air 11-inch M3 simulator on iPadOS 18.6, the original React Native 0.2.0 client sometimes opened a blank window after Swift build 456. Starting a new process alone did not reliably recover it. An iPhone 16 Pro simulator returned successfully with the starter vault. Repeat on signed devices with a disposable installation before drawing conclusions about distribution builds.

1. Use the same development identifier for both clients. Start with a local Desk vault and a separate offline Git vault named Travel. Use different list fields in each. Leave automatic sync off. Open Plans.md in Desk and save the two preference files, catalog, sync history, notes, branch, Git HEAD and working tree status.
2. Install Swift over React Native without uninstalling. Open Plans.md, leave the editor visible and install the original client over Swift. Check the first launch, another cold launch and a return after a device restart. Record the visible note and list fields, including when a process launches with no accessible controls.
3. If the window stays blank, preserve the failed state. On the disposable device, open the app switcher **after the blank window appears**, swipe away the Tolaria card and reopen the same installed client. Recheck after a cold launch. Dismissing Swift before installing the previous client failed to prevent the blank window in a separate run. Keep the installation and its data intact throughout.
4. Follow a link to Travel and one back to Desk. Verify the selected vault and content each time. Compare all saved files and check sync history separately. In the simulator the old client added pending entries on switching, with automatic sync off, the Git branch and HEAD unchanged and a clean working tree.

### Window restoration on iPadOS 18.6

Build 458 reproduced the blank return with the original React Native client. A retained Swift window survived the install. Dismissing a failed window had restored the editor in an earlier run. Disabling multiple windows or copying the old name alone also left one side of the transition blank.

Build 459 declares the original single window, named `Default Configuration`, in the built app's scene manifest. Check the installed Info.plist because Xcode can replace the source manifest during generation. UIKit uses `VaultWindowDelegate` for both new and restored windows. It hosts the SwiftUI workspace and delivers launch URLs and later links. If an earlier Swift preview left an application scene with no window, the app reconnects it when UIKit announces the scene. Neither client edits the system's saved session files.

On a disposable iPad Air simulator the upgrade opened Desk and the direct return displayed Workshop planning. A second cold launch and a simulator restart also restored the editor. Starting with Swift on a fresh installation and then installing React Native restored the editor twice. A separate run followed links to Travel and Desk and saved a text edit on backgrounding. The equivalent iPhone 16 Pro upgrade and return reopened the note list. Both simulators used development identifiers and test vaults.

Test the first confirmed URL separately. With an earlier Swift-only session, the first link after the system Open prompt left Desk visible. A link while the app was open and a second cold launch both displayed Travel. The isolated USB preview does not register the public URL scheme.

Treat window restoration and preference recovery as separate checks. The unprepared fixture retained both preference files on disk while the original client omitted the custom fields. Use the [compatible client](#return-through-a-compatible-react-native-client) to test prepared vaults. The signed switch still needs device verification.

## If a check fails

Hold promotion. Preserve the affected sandbox and its evidence. Repeat the failure against a backup with the previous compatible binary. Verify the old client can read data written by Swift before allowing a return. If the previous format cannot read the data, keep the backup intact and ship a reviewed forward repair. Never use an Expo rollback to replace a Swift executable.

[Current verification record](Verification.md) lists which checks have only simulator or fixture evidence.
