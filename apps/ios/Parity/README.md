# Native iOS capability map

The reference is [Tolaria Mobile at b258dfdb1](https://github.com/refactoringhq/tolaria/tree/b258dfdb1a16ca9bdeac2a4740d4e79dd5a93608/apps/mobile). The native UI branch predates some of those behaviors. Each matrix lists what to preserve, the intended native interaction and the checks required to claim parity. A mapped row is a requirement, not evidence that the feature has shipped.

| Capability | Where to find its reference behavior and native acceptance criteria |
| --- | --- |
| Browsing, iPad panels, collection membership, gestures, bulk actions, history, Quick Open, keyboard, palette, Type definitions, folder operations, saved views and boards | [Library and navigation](Library.md) |
| Document lifecycle, Markdown, plain text, file previews, tables, diagrams, math, whiteboards, attachments, inspector, relationships and undo | [Editing and properties](Editing.md) |
| Every workspace mutation and its corresponding persistence checks, all 31 formatting actions and 15 slash commands | [Command and edit inventories](Editing.md) |
| Starter vault, upgrades, saved vaults, bookmarks, Files, GitHub authentication, Git, scheduling, recovery and conflicts | [Storage and sync](Storage.md) |
| Settings, update channels, accessibility, privacy, sharing, deep links, crash diagnostics and release identity | [System integration](Storage.md) and [library acceptance](Library.md) |

## What is implemented

The three implementation tables cover all 214 requirements. Each entry points to its Swift implementation and names outstanding differences. The [verification record](Verification.md) separates automated checks from simulator evidence and untested conditions.

- [Library and navigation implementation](LibraryStatus.md)
- [Editing and properties implementation](EditingStatus.md)
- [Storage and sync implementation](StorageStatus.md)
- [Signed upgrade and recovery plan](SignedUpgrade.md)

## What should feel familiar

- [Notes on iPhone](https://support.apple.com/guide/iphone/iph1ac0b3a2/ios) keeps writing in the document and exposes formatting at the keyboard. In Tolaria, a new document starts in its first heading. Existing documents open without summoning the keyboard.
- [SwiftUI inspectors](https://developer.apple.com/videos/play/wwdc2023/10161/) keep context visible while people work on details. Use a detented sheet on a phone and attach the trailing inspector to the entire split view on iPad. Restore the prior column choice on dismissal.
- [Apple’s toolbar and search overview](https://developer.apple.com/videos/play/meet-with-apple/201/) places frequent actions within reach. Use the system toolbar, a labeled vault picker, a separate sync status control and the standard search presentation. Preserve keyboard equivalents on iPad.

## Verification levels

1. **Mapped** means there is an observable reference, a target behavior and a way to test it.
2. **Core tested** means an isolated Swift test protects a rule, including error cases where applicable.
3. **Device flow tested** means an actual app build has performed the flow on the named simulator or device, with saved evidence and cold disk readback where applicable.
4. **Parity verified** requires the full acceptance criteria for both phone and tablet, including accessibility, recovery, motion and adverse conditions. A successful build alone cannot establish parity.

Keep the development bundle and any QA vault isolated from the installed mobile app. The TestFlight replacement, production entitlements and migration rehearsal are separate from local simulator checks.
