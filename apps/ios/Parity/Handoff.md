# Native iOS handoff · 29 December 2026

**Resume on `mobile-native-ui` in `apps/ios`.** The last signed development preview is 508 at [4e90648a6](https://github.com/refactoringhq/tolaria/commit/4e90648a6587c6fcac112e49ae6ddde03f8cb969). The 509 work in this handoff is a simulator build. It has not been installed on a personal device or distributed. Keep the existing React Native app available. The switch to Swift still needs a signed migration rehearsal.

## Development since the 509 snapshot

Start with the [latest hardening, visual parity, and performance pass](Verification.md#hardening-visual-parity-and-performance-pass), then the [startup and navigation checks](Verification.md#large-vault-startup-and-the-first-inbox-tap) and [Mac mini results](Verification.md#mac-mini-verification-after-the-branch-audit). On `mobile-native-ui` through `d3cb428c6`, the branch hardened iCloud/Files bookmark and directory handling, GitHub App token refresh and Git push/fetch/conflict recovery, transfer-draft and background-cancellation cleanup, and React Native GitHub App rollback refresh; resolved 12 iPhone/iPad visual parity defects against the prototypes; and removed key large-vault, typing, and iPad split-view stalls. On Xcode 27.1 / iOS 27.0 simulators, all 1,438 Apple-platform Swift tests (`98` workspace-access, `1,251` core, `89` Git), all 2,808 shared mobile tests, an unmodified Debug `build-for-testing`, `7/7` iPhone `EditorHardwareShortcutTests`, and `TabletPaneFlowTests/testAccessibilityFollowsTheVisiblePaneInPortrait` passed. Keep the 18.6 checks below as historical evidence and verify the current build on older systems and physical devices.

The earlier [branch audit](Verification.md#branch-audit-after-the-509-handoff) records the initial post-509 checks (valid primary catalog required for Git checkout removal, table boundary and backlink protection when editing links, attachment path fidelity, disabled filename preservation during [settings recovery](SignedUpgrade.md#installation-preferences-on-return), and Shift-Command-I delayed-save/draft protection). Start native QA with the [updated keyboard fixtures](Verification.md#editor-keyboard-shortcuts--l30). The results below describe the original handoff. No newer signed build or device verification is implied.

## Start on another machine

From a fresh checkout of `refactoringhq/tolaria`, switch to `mobile-native-ui` and read the repository's `AGENTS.md`. This file is at `apps/ios/Parity/Handoff.md`. All design references and test evidence listed below travel with the branch.

- Open the [iPhone prototype](Prototypes/iPhone.html) and [iPad prototype](Prototypes/iPad.html) from the checkout in a browser. They run offline. On GitHub, download the HTML before opening it.
- Compare Personal → Inbox → Launch meeting. Open Properties, close it and edit the note. Treat the later review changes at the end of this document as the current design direction.
- Extract [Tolaria-iOS-Handoff-509.zip](Tolaria-iOS-Handoff-509.zip) and open `START-HERE.md` for the December snapshot. It includes the same prototypes, the 508 feature inventory, simulator screenshots, test outcomes and motion measurements. Use this branch's [capability map](README.md) for subsequent changes.

## Build and verify

1. Follow the [build instructions](../README.md) with a disposable simulator and test vault. The target is iOS 17 or later. This pass used Xcode 26.3 and the 18.6 simulator. The direct simulator build excludes the icon catalog.
2. Run `swift test --package-path apps` from the repository root. For UI checks use the Tolaria scheme and the [fixture instructions](Verification.md#editor-keyboard-shortcuts--l30). Start with the shortcut issue below before doing another broad UI pass.
3. Keep the branch separate until the native design and release plan are approved. Do not point the preview at a user's vault or replace an existing installation for testing.

## Next check · L30 and the first Inbox tap

The [latest SE run](Verification.md#large-vault-startup-and-the-first-inbox-tap) reproduced a return to Inbox before keyboard input. The compact navigation fix passed both first-tap tests. Run `testFirstPhoneTapOpensTheNoteAndBackStillReturnsToInbox` before testing shortcuts. Keep the [earlier iOS 27 observations](Verification.md#editing-toolbar-and-keyboard-on-ios-27) for comparison. Check repeated cold starts, interactive Back and split-view resizing on a physical iPad with a keyboard. The following observations are from the earlier 509 run.

[InspectorShortcut](../App/InspectorShortcut.swift) registers Shift-Command-I on the current window through [WorkspaceRoot](../App/WorkspaceRoot.swift). The command stays registered across sheet presentation. Command-I still belongs to the text editor. This change addresses missed key presses after Done and after closing Properties on iPhone. It still needs a reliable result under repeated input.

- Run [EditorHardwareShortcutTests](../UITests/EditorHardwareShortcutTests.swift) with `TOLARIA_HARDWARE_FIXTURE=1` in the test runner. Each run needs the four fresh notes described in the fixture. Use an iPhone 16 Pro and 11-inch iPad Air. The full 509 run passed three of four cases on each.
- On iPhone, type “, ink” at the end of Guide and press ⇧⌘I once. The inspector appeared briefly and closed before XCTest could find its Close button. On iPad, edit Tide, tap Done and press ⇧⌘I once. The inspector sometimes stayed closed. Italics, Undo and Settings passed on both. A final two-test iPhone rerun passed the editing case and missed the shortcut after Done. Keep both paths open.
- In a separate simulated hardware check, on both devices, one Escape closed Properties and four subsequent ⇧⌘I presses alternated between open and closed. All ten files per full run matched expected bytes. The two intentional suffixes were the only edits. No physical keyboard was used.
- Next, compare press, release and action timestamps with the sheet and column transitions on a physical keyboard and with XCTest. Determine whether the extra transition comes from repeated input, duplicate delivery or dismissal. Avoid a timed debounce that would swallow a deliberate second press. Verify repeated open, close and Escape from both editing and idle states without changing the note, losing selection or closing a nested form.

## Remaining work in priority order

| Area | Next check | Acceptance |
| --- | --- | --- |
| Upgrade and rollback | Follow the [signed upgrade plan](SignedUpgrade.md) on backed-up disposable iPhone and iPad installations. Test both a fresh install and an in-place replacement, then return to a compatible React Native binary. | A cold launch, restart and first deep link restore the right vault and window. Compare notes, attachments, custom list fields, pending writes, conflicts, Git state, Keychain access and Files bookmarks. Earlier iPad window and list-field problems make rollback a release gate. |
| GitHub and Files | Repeat device pairing with the app backgrounded, expired credentials, private repository search, clone, push, offline retry and conflict resolution. Revoke and reconnect an iCloud folder during a write. | Pairing resumes once, drafts survive interruption, and retries preserve both versions without duplicating writes. [Public HTTPS checks](StorageStatus.md#public-github-checks) and local merge tests cover only part of this. |
| Performance and UI | Compare Personal → Inbox → Launch meeting with the iPhone and iPad prototypes. Measure large-vault opening, Settings, editor focus and inspector transitions under normal load. | Explain the long simulated frame gaps, especially on iPad. Check real hardware, iOS 26 materials and icons, oldest supported OS, compact multitasking, both orientations, external keyboard, VoiceOver, Dynamic Type and Reduce Motion. |
| Recovery | Finish the [workspace mutation and recovery checks](EditingStatus.md#workspace-mutations). Include disk-full conditions, interrupted publication and background expiry. | Each operation needs cold readback and a failure or cancellation check. New Note must wait for an outstanding save and Retry must preserve the draft. |
| Distribution | Configure the signed release feed and TestFlight handoff. Verify channel identity, offline updates, signing entitlements, consent withdrawal, diagnostics and symbolication. | Confirm installation and rollback on signed builds. Selecting Alpha or Stable alone does not install a Swift binary. Production promotion is separate. |

## Coverage and design references

The [inventory](README.md) maps **218 requirements**. It records intended behavior and implementation paths. Use the [verification record](Verification.md) for proof and limitations. The Apple-platform Swift suites currently pass 1,438 tests (1,251 core, 89 Git, 98 workspace-access; up from 1,209 at the 509 handoff). The native branch has no server-side Codacy analysis. Local checks and the main-branch dashboard measure different sources.

| Reference | Scope |
| --- | --- |
| [Library and navigation](LibraryStatus.md) | 59 requirements covering collections, iPad panels, gestures, keyboard, search and settings |
| [Editor and properties](EditingStatus.md) | 124 requirements covering editing, formatting, slash commands, special blocks, properties, file changes and recovery |
| [Storage and sync](StorageStatus.md) | 35 requirements covering vaults, Git, Files, recovery and system services |

Use the prototype for visual decisions and retain the later review changes. Keep system navigation controls native, use Phosphor for app icons, group vault and sync actions under the sidebar folder, and keep only More in the note list header. Keep the editable filename and auto-name in Properties. Relationships use the note icon, an unlink control and aligned Add. Backlinks belong in Neighborhood. Check the keyboard toolbar, blue list markers, text spacing and rendered blocks against the [design criteria](README.md#completion-goal).
