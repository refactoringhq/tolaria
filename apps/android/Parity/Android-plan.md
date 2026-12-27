# Tolaria for Android · Feature parity plan

Build the native Android version of Tolaria with the existing mobile app's capabilities and the [interactive Android prototype](../Tolaria-Android.html) as the design reference. The editable [prototype source](../tolaria-android-source.html) is included. It uses sample data. Its sync, vaults, keyboard and file actions illustrate the experience. They do not prove any Android functionality.

## Start here

1. Open the prototype and walk through Personal → Inbox → Launch meeting. Use the same content for screenshots on Android. Try search, keyboard editing, links, tasks, Properties, Settings, vault switching and manual sync.
2. Open [Android-parity.csv](Android-parity.csv). Filter by phase and keep the original requirement IDs. All 214 Android entries start as **Unassessed**. Record any existing Android implementation before adding code.
3. Compare with [React Native at 444eaaa59](https://github.com/refactoringhq/tolaria/tree/444eaaa597271dae2361c7444720d567fa2c6f34/apps/mobile). Inspect newer changes to `apps/mobile` on main before implementation. Follow the repository's current instructions and use a separate worktree from the Swift app.
4. Use Kotlin, Jetpack Compose and Material 3 as the proposed native stack. Match user-visible behavior and stored data. Use the Android prototype when the older interface conflicts with the redesign. Document any deliberate differences alongside the requirement.

## Scope and suggested order

| Phase | Rows | Deliverable and exit check |
| --- | ---: | --- |
| 1 | 21 | Open an offline starter vault, select or add a vault and create a note. Verify import cancellation, first edit, save and process restart. |
| 2 | 18 | Build navigation, adaptive list and editor panes, drawer, search entry point, selection and gestures. Return to the same note, scroll position and selection after Back or resize. |
| 3 | 62 | Complete search, palette, Properties, formatting and slash commands. Check keyboard composition, screen selection, undo, cancel and source preservation. |
| 4 | 62 | Complete organization, file operations, all workspace changes, journaling and recovery. Verify bytes on disk after restart and failure. |
| 5 | 22 | Finish saved views, boards, Types, suggestions, links, tables, equations, diagrams, whiteboards, media and sharing. Reopen exported and edited examples. |
| 6 | 14 | Implement GitHub sign-in, private clone, manual and automatic Git, conflict review and reconnect. Verify both local and remote results with disposable repositories. |
| 7 | 15 | Close remaining performance, accessibility, privacy, upgrade, deep link and release checks. Keep release changes and production data separate from development. |

These phases group the acceptance checks. Build the first working save and recovery path during phase 1. Check accessibility, data safety and animations throughout. Phase 7 is the final cross-device review.

## Reference matrices

- [Library and navigation](reference/Library.md) covers L01–L58.
- [Editing and properties](reference/Editing.md) covers E01–E19, F01–F31, S01–S15, B01–B05, P01–P05, W01–W38 and R01–R08.
- [Storage, sync and Settings](reference/Storage.md) covers V01–V35.

The original matrices describe iOS mappings at the earlier [b258dfdb1 baseline](https://github.com/refactoringhq/tolaria/tree/b258dfdb1a16ca9bdeac2a4740d4e79dd5a93608/apps/mobile). The Android column in the CSV takes precedence over Apple-specific mechanisms. Each row links to the original source line. The unchanged [iOS plan](reference/README.md), implementation tables, [verification notes](reference/Verification.md) and [upgrade rehearsal](reference/SignedUpgrade.md) are included for context. Open the [repository copy](https://github.com/refactoringhq/tolaria/tree/d3efd611c3d7b2394774219f87defb044f471687/apps/ios/Parity) to follow relative links into code outside this archive. Repository access is required for those links.

## Android-specific acceptance

- **Navigation and Back.** Test Android system Back and cancelled predictive Back with the keyboard, drawers, selection, search, linked notes and nested sheets. One completed gesture dismisses one layer. Return to the original search result or collection without losing the draft. Keep text selection, horizontal tables and list swipes independent.
- **Editing.** Keep one document session during rotation, split screen and pane changes. Test Gboard composition, accented and non-Latin text, emoji, clipboard, dictation and physical keyboard shortcuts. Show the note title in the document. Preserve explicit rename and rename-to-title under file actions. Use the Android toolbar and selection behavior.
- **Properties and layout.** Use the prototype's sheet on compact screens. On wider windows, allow a trailing inspector and keep the editor visible. Compare Type, Status, Folder, custom fields, references and backlinks. Preserve scroll, unsaved text, selection and focus on size changes.
- **Storage Access Framework.** A change after the original inventory affects Android import. Read the updated [picker](https://github.com/refactoringhq/tolaria/blob/444eaaa597271dae2361c7444720d567fa2c6f34/apps/mobile/src/workspace/nativeWorkspacePicker.ts) and [tests](https://github.com/refactoringhq/tolaria/blob/444eaaa597271dae2361c7444720d567fa2c6f34/apps/mobile/src/workspace/nativeWorkspacePicker.test.ts). The fallback imports a picked `content://` directory into a unique managed local vault. Preserve its display name, keep the source untouched and clean up partial copies after failure. Verify offline relaunch. Track two-way provider linking as a separate capability where supported.
- **Sync and background work.** Confirm which vault is local, linked or Git-backed. Distinguish unsaved edits, local commits, pending uploads and server confirmation. Test process death, unavailable storage, expired credentials and competing changes. Avoid duplicate background transfers or silently committing in manual mode.
- **Upgrade and privacy.** Read the [profile-specific Android identity](https://github.com/refactoringhq/tolaria/blob/444eaaa597271dae2361c7444720d567fa2c6f34/apps/mobile/app.config.js) before testing replacement. Use an isolated development ID. Rehearse a compatible signed upgrade with disposable data and validate vaults, credentials, history and rollback. Verify opt-in and opt-out against the [Android telemetry tests](https://github.com/refactoringhq/tolaria/blob/444eaaa597271dae2361c7444720d567fa2c6f34/apps/mobile/src/analytics/androidTelemetryOptIn.test.ts). Keep user content out of logs and screenshots.

## Definition of done

Record the build, Android version, device, width, input method, fixture, result and evidence for each applicable requirement. Keep implementation, automated checks, device checks and verified parity separate. If an Apple-specific requirement has no Android counterpart, explain which outcome replaces it and how that outcome was verified.

For each of the 38 workspace operations, check success after reopening and a failure, cancellation or interruption. Compare raw files and metadata, including unaffected files. A cancelled edit or no-op should leave bytes unchanged. For sync, inspect the remote state as well. Test only with disposable vaults and isolated accounts.

Capture comparable phone and tablet screenshots plus recordings and frame timing for list, editor, keyboard, swipe, drawer and inspector transitions. Test dark mode, TalkBack, large text, reduced motion, offline launch and large vaults. Keep unverified cases open. Never count the Swift test results as Android evidence.
