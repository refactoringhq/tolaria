# Native iOS capability map

[Current studio comparison and native changes](StudioParity.md) · [218-action baseline and verification steps](StudioCapabilities.csv)

The original reference is [Tolaria Mobile at b258dfdb1](https://github.com/refactoringhq/tolaria/tree/b258dfdb1a16ca9bdeac2a4740d4e79dd5a93608/apps/mobile). [Mobile changes through 860b4a1f1](https://github.com/refactoringhq/tolaria/compare/b258dfdb1...860b4a1f1) add three slash commands. The other mobile change in this interval handles Android folder imports. iOS continues to link folders with Files. [Changes through 498746c8f](https://github.com/refactoringhq/tolaria/compare/860b4a1f1...498746c8f94226f01bb986f673a9fa2062043c46) switch both GitHub access links to the Tolaria app installation page. The Swift picker uses the same destination in [V15](StorageStatus.md). The remaining changes under `apps/mobile` in this interval are tests. Each matrix lists what to preserve, the intended native interaction and the checks required to claim parity. Each row needs separate verification.

| Capability | Where to find its reference behavior and native acceptance criteria |
| --- | --- |
| Browsing, iPad panels, collection membership, gestures, bulk actions, history, Quick Open, keyboard, palette, Type definitions, folder operations, saved views and boards | [Library and navigation](Library.md) |
| Document lifecycle, Markdown, plain text, file previews, tables, diagrams, math, whiteboards, attachments, inspector, relationships and undo | [Editing and properties](Editing.md) |
| Every workspace mutation and its corresponding persistence checks, all 31 formatting actions and 18 slash commands | [Command and edit inventories](Editing.md) |
| Starter vault, upgrades, saved vaults, bookmarks, Files, GitHub authentication, Git, scheduling, recovery and conflicts | [Storage and sync](Storage.md) |
| Settings, update channels, accessibility, privacy, sharing, deep links, crash diagnostics and release identity | [System integration](Storage.md) and [library acceptance](Library.md) |

## Completion goal

Build the full native Swift app for iPhone and iPad. Completion requires **both feature parity with Tolaria Mobile and look-and-feel parity with the interactive prototype**. When the current app and the prototype disagree on the interface, follow the prototype. Preserve the underlying capabilities and make them accessible in the new design. The iPad layout adapts the same hierarchy to available space.

Use the saved iPhone prototype from this design session as the visual reference. Start with Personal → Inbox → Launch meeting. Use matching content and the same interaction state for direct comparisons.

| Area | Acceptance criteria |
| --- | --- |
| Visual language | Use Phosphor for app icons. Preserve custom note icons. Match the typography, spacing, restrained colors, rounded controls, selection states and material treatment of the prototype. |
| Inbox and collections | Place the count beside the title. Align two-line previews under their titles. Keep distinct day headings, favorite and time indicators, thumbnails, the bottom Search field and prominent compose action. Preserve filtering, swipe gestures and selection. |
| Navigation | Compare the sidebar, vault menu, sync status, manual sync, Settings, search and creation flows. Keep the current note, scroll position and selection across pane changes. |
| Editor | Remove the filename from the header. Keep rename and file operations available. Match the compact metadata row, reading and typing controls, keyboard toolbar, task styling and section disclosure. |
| Properties | Group Type, Status, Folder and Filename first. Show each relationship with its target icon, an × to unlink it and an aligned Add row. Keep backlinks in Neighborhood and follow body links in the note. Compare medium and expanded sheets on iPhone, and the trailing inspector on iPad. Keep custom fields and file identity accessible. |
| iPad | Check the sidebar, list, editor and inspector at full and compact widths, in both orientations, with touch and hardware keyboard input. Preserve the writing area as panels appear and disappear. |
| Motion and accessibility | Compare opening, dismissing, scrolling, dragging, typing and switching notes. Check interruption, focus and gestures, including Reduce Motion, VoiceOver, larger text, light and dark appearances. |

Before marking a flow verified, inspect side-by-side captures of the prototype and the running Swift app and record outstanding differences. Use recordings and frame measurements for motion. Include the build, runtime, device, input method and fixture. Count an unverified visual or behavioral requirement as open even when its implementation and automated tests are present.

## What is implemented

The three implementation tables cover 218 requirements. These include the [experimental Obsidian Bases reader](https://github.com/refactoringhq/tolaria/commit/906f1c8086895e7e4449988da56fc7090bec9b0e) added to mobile after the initial 217 requirements. Run the iOS app with `-ff_obsidian_bases YES` to test L59. The default keeps the feature off. Each entry points to its Swift implementation and names outstanding differences. The [verification record](Verification.md) separates automated checks from simulator evidence and untested conditions.

- [Library and navigation implementation](LibraryStatus.md)
- [Editing and properties implementation](EditingStatus.md)
- [Storage and sync implementation](StorageStatus.md)
- [Signed upgrade and recovery plan](SignedUpgrade.md)

## What should feel familiar

- [Notes on iPhone](https://support.apple.com/guide/iphone/iph1ac0b3a2/ios) keeps writing in the document and exposes formatting at the keyboard. In Tolaria, a new document starts in its first heading. Existing documents open without summoning the keyboard.
- [SwiftUI inspectors](https://developer.apple.com/videos/play/wwdc2023/10161/) keep context visible while people work on details. Use a detented sheet on a phone and attach the trailing inspector to the entire split view on iPad. Restore the prior column choice on dismissal.
- [Apple’s toolbar and search overview](https://developer.apple.com/videos/play/meet-with-apple/201/) places frequent actions within reach. Use the system toolbar and standard search presentation. The sidebar folder menu groups sync status, Sync and vault actions. Keep just More at the trailing edge of the note list. Preserve keyboard equivalents on iPad.

## Verification levels

1. **Mapped** means there is an observable reference, a target behavior and a way to test it.
2. **Core tested** means an isolated Swift test protects a rule, including error cases where applicable.
3. **Device flow tested** means an actual app build has performed the flow on the named simulator or device, with saved evidence and cold disk readback where applicable.
4. **Parity verified** requires the full feature and design criteria above for both phone and tablet, including accessibility, recovery, motion and adverse conditions. A successful build alone cannot establish parity.

Keep the development bundle and any QA vault isolated from the installed mobile app. The TestFlight replacement, production entitlements and migration rehearsal are separate from local simulator checks.
