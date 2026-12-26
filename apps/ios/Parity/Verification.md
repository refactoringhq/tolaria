# Native iOS verification

The [capability map](README.md) compares the app with Tolaria Mobile at `b258dfdb1`. The following checks apply to the development app on `mobile-native-ui`. They cover selected paths through the 214 requirements. Every path still needs its own acceptance evidence before the native app can replace the installed client.

## Local checks

| Check | Result |
| --- | --- |
| Swift document, storage and workspace package | 641 tests passed. Included draft recovery during concurrent edits, interrupted writes, folder operations, properties, preferences, links, history, Markdown, exports and coordinated Files logic. |
| Swift Git package | 85 tests passed using disposable repositories. Included branch history, merges, conflicts, exclusions, private files and stale upload approvals. |
| Existing React Native app on this branch | Lint and typecheck passed. All 2,777 tests passed with `VITEST_MAX_WORKERS=2`. |
| iOS app | Xcode 26.3 on macOS 15.6, iOS 26.2 SDK, arm64 simulator Debug and Release, unsigned arm64 device Release. The direct-target [build instructions](../README.md) exclude icons on this host. |
| UI tests | Before the link gesture change, ran 28 XCUITest cases using the [local test manifest](../README.md) against the same Debug app executable. On iOS 18.6, iPhone 16 Pro passed 24 cases and skipped four tablet cases. On iPadOS 18.6, iPad Air passed 26 and skipped two phone cases. Each iPhone 15 Pro run on 17.5 passed 23, skipped four tablet cases and failed one. All 74 applicable test and device combinations passed at least once across the runs. See the 17.5 failures below. |
| Localization | Verified 21 locale catalogs against 1,432 English keys, including 47 additions. Visual review used English. |

## Simulator runs

All exercises used isolated development containers and disposable vaults. Runs used iOS or iPadOS 18.6 unless otherwise specified. Screenshots, Markdown snapshots, transfer logs and recordings stay outside the source tree. No account credentials or existing customer vaults were used.

- **iPhone 16 Pro** — Switched vaults, created a local vault, opened Settings and the GitHub connection panel, composed a note with a task, checked it, edited a property and reopened the document. Checked title changes and inbound links, move and undo, cancellation, smart punctuation and redo. Compared saved bytes and restored content on disk. Followed internal links and previewed a PDF. Backgrounding during a plain-text edit preserved CRLF line endings. Checked the system Find and Replace panel. Deleted a text file from its own command palette and used Undo to restore identical bytes. In source mode, Return accepted the suggested wikilink and the exact path was present on disk.
- **Git working copy on iPhone** — Made a local commit and checked its ID. A pull gesture with pending edits in manual mode requested a commit. Renaming a previously ignored file required explicit review before committing it. Checked the working tree, index and branch head without contacting a remote.
- **iPad Air 11-inch** — Exercised portrait and landscape, sidebar changes, text reflow, touch and keyboard selection, reading mode, task checkboxes, Type configuration, list filters, visible fields, inspector opening and dismissal. Replaced an open file externally, continued editing and verified that Keep Both preserved the incoming and local contents independently.
- **6,000 notes** — Tested cached selection, scrolling beyond the first window, note history, property gestures, link aliases, link following, icon persistence and list preferences across a restart. A separate delayed-start run exercised selecting a cached note before live indexing completed.

## Automated navigation and editing regressions

- A controlled delay tested Cancel, a newer selection, Quick Open, timeout and Retry, with Back where applicable. These passed five cases on each phone and four on iPad. A package test checks that Retry of a failed Back action preserves Forward. A stalled file read lets a different note finish saving after recovery.
- On both phones and iPad, the native Select All menu and Code action wrapped a literal backtick with longer markers. The second toggle returned the original text. The check compares the text in the editor. Simulator hardware key injection was inconsistent.
- The toolbar test opens the vault choices, manages vaults, cancels a read and opens the local status destination. The iPad test also passed with enlarged accessibility text, increased contrast and Dark Mode. The full vault name remains available to accessibility when the visible text truncates.
- A failed Organize action left the row in Inbox. Retry removed it once and Undo restored it across relaunch. Markdown checksums matched on all three devices. An external file triggered the iOS 18.6 failure. The other devices used a Debug write interruption. Package tests cover a switched vault, a stale, missing or malformed note, independent changes, both directions of all three flags and recovery of an interrupted write.

- A rapid first line could end up split between the title and end of the document. On iOS 17.5, saving and reopening a new note now preserves the full first line and body. A UIKit edit in progress no longer receives its own intermediate SwiftUI state as a replacement.
- An iOS 17 list gesture captured vertical scroll. The revised long press tracks the button state, cancels when a row loses its press and allows the list to move. The UI test scrolls to a guide, holds to enter selection and checks that no editor opened.
- The iPad test drags the divider through the list and editor-only positions, restores the full library and verifies that the editor still contains the typed text. Other tests select Inbox twice in portrait and send Down with the list hidden and visible.
- New note focus is preserved on iPad even when the system prepares a hidden inspector. Opening Properties relinquishes the note keyboard. The form tests check cancellation, typed text, Return, button visibility and rotation. The iPad test distinguishes an attached keyboard from the full on-screen keyboard. Hardware input in Simulator still needs confirmation on a device.
- Rich task lists continue with an unchecked row, exit on an empty row and survive relaunch. The inline toolbar test types plain text after bold without inserting extra markup. The package checks checked tasks with extra spaces, literal regions, ordered numbering, indentation and delimiter boundaries.
- Quick Open searches notes and files, preserving the 16-result limit and excluding hidden metadata. On iPhone and iPad the UI test enters the numeric prefix of a starter image, opens the result with Return, closes the reader and reopens the same file from Recents. The system can disable Return for an empty query.
- Replace All in rich editing could remove both bullets when changing hyphens inside words. A test types two rows, replaces the hyphens and reopens the note. On iOS 17.5, the previous saved file lost both bullets and the new one kept them. The Find and Replace fields have individual identifiers. On the same phone the form and replacement checks passed with the first accessibility content size, increased contrast and dark appearance. This covers selected controls and one size.
- Quoted tasks, spaced dividers, nonbreaking separators, regex captures, mixed inline styles, CRLF boundaries and a 1,000-row list have package regressions. Rich search excludes line separators. Source search still allows multiline matches.
- Saved view tests use times on the same day, explicit offsets, fractions of a second and mixed day and timestamp values. The nine filter tests passed with the process time zone set to Europe/Rome, America/Los_Angeles, Asia/Kathmandu and UTC.
- A first tap on an unfocused link could open the destination. After that was corrected, inserting a character revealed it could land on the line below. A plain heading could lose a word. The editor now places the caret at the text position resolved before keyboard focus. The metadata row stays in place. Two new tests check insertion within a link and a heading, the surrounding text, and opening a link via long-press. On iPhone 17.5, iPhone 18.6 and iPad 18.6, the menu preview highlighted just the link. Command and Control were checked at the rule level. Actual pointer input still needs hardware.
- Moving an attachment or the note that references it preserves explicit relative paths and link labels. Disk checks compare Markdown before, after and following Undo. A separate case checks that a Markdown link rewrite leaves a literal MDX example unchanged. Deferred recovery retains a mixed-case `.MARKDOWN` path.
- The note menu keeps Delete directly reachable with grouped File and Share actions. The menu test reads the accessible titles because the iOS 17 menu omits the SwiftUI identifiers. A separate flow creates, deletes, undoes and reopens a note and verifies there is only one matching row after launch.
- Favorites tests reopen the saved metadata, handle quoted and legacy keys, preserve archived notes during reordering and check that boundary moves have no effect on Undo.
- Offline Git tests cover clearing checkpointed paths, keeping an unpublished commit visible after restart and identifying a saved checkout despite spelling differences in a GitHub URL. Navigation tests rename a Type or saved view while Back and Forward retain the prior locations.

- With a note open, the keyboard missed its newly saved title. On iOS 18.6, iPadOS 18.6 and iOS 17.5, typing a unique heading and a wikilink query now produces a match in the same editor. The saved Markdown contained the underlying note path on each simulator. Package tests cover renamed and removed choices, archive, tags, aliases, Person membership and retaining the highlighted path after a reorder. Body-only edits and favorite changes keep the previous suggestion list.

## Recovery regressions

- A forced quit on iPhone 16 Pro with iOS 18.6 interrupted startup after the app restored a note. On relaunch the note matched the input bytes, both copies of sync history recorded the pending path, and the upload indicator appeared in the list. Tests also cover a blocked history backup, stale acknowledgements, both paths of a move, typing during a transfer and a protected rescue copy.
- Git tests import tracked executables saved on disk as ordinary files. Editing a note, committing an unrelated change and recovering a fast-forward retain the Git mode. Added permissions still produce a change. Interrupted checkouts with matching additions and file-to-folder replacements in both directions preserve existing data. Different bytes and unrelated staged paths block recovery.
- An unopened Git vault retained the original list settings, including unknown fields, across two simulated container changes. Reading its settings on the first launch was unnecessary. Duplicate filename candidates block assignment.
- Settings tests repeat failed writes and reject a stale Retry action after another failure replaces the original. A delayed history retry cannot submit a previous analytics choice. On iPhone 16 Pro with iOS 18.6 the packaged app hit a real file obstruction. Removing the obstruction, tapping Retry and relaunching confirmed the new channel choice. Both settings flows also passed in the Debug iPad app. On a reused iPad with 87 inbox entries, the test stopped scrolling before reaching its target. The test now locates the guide beyond the initial window. Inspector expansion and settings recovery both passed on repeat.
- With an offline Git fixture on iOS 18.6, a failed AutoGit disable kept Sync now unavailable. Retry saved manual mode and a cold launch restored it. A separate run started with two unreadable settings copies. Restoring those files allowed the Sync sheet to reload them without leaving the vault. The repeatable Debug test simulates a single bad read against valid files.
- Package tests check the transition to background during a settings write. They also cover retaining manual controls after a failed enable, avoiding a stale Git action after a failed disable and leaving linked Files independent of unrelated consent errors.
- Recovery tests import legacy labels and links, protect an empty catalog when a primary list is invalid, reject unreadable folders before migration, preserve valid Git selections and let stale selections fall away.
- On-disk Type tests replay an interrupted rename once, undo and redo the new name and links, restore a deleted definition and preserve the order of two inferred sections across relaunch. A batch that references a missing file leaves the previous Undo entry intact.
- Channel tests apply Stable to fresh and legacy settings, preserve a saved Alpha preference across relaunch, reject an invalid preference and leave the prior selection intact on a failed write. The UI flow checks the installed development identity after opting into Alpha and restores Stable.
- Files tests check incoming and outgoing changes, explicit conflict resolution, interrupted journals and an externally changed working copy. A provider returning invalid UTF-8 for a previously empty file forces a retry. A selected note can be read under the mutation lock during a Files merge. The read permission ends on success and failure and excludes unlinked checkouts.
- A failed catalog write after checkout left a copy outside the vault list. Repeating the operation now reuses a matching completed checkout. Tests cover a missing copy, an incomplete download, a different remote configuration and a later deliberate removal from the vault list. A recovered checkout does not advance the last successful sync.
- A previewed file replaced at the same path could be moved. Both move and delete compare the original preview with the file fingerprint. Tests verify that rejected actions leave the new content and inbound links alone.
- Atomic writes changed the file creation date, which moved notes in views sorted by Created. Tests now preserve a backdated local file across a draft write, a journaled revision and Undo. Restoring timestamps is best effort. A provider, interrupted recovery or a Git checkout can still supply a different creation date.

## Motion and responsiveness

Debug display-link samples were analyzed with the TOL-339 frame checks. In the `pad45` portrait run the list and editor stayed fixed across 678 samples. Both inspector slides met the 60 Hz threshold during motion. The complete windows failed with peak gaps of 93.85 ms before opening and 78.41 ms before closing. The first editor sample followed a 601 ms gap. The comparison build `pad43` recorded 165 ms and 180 ms respectively. These samples measure callback spacing. They do not measure touch latency.

In `pad63home`, the inspector completed both slides within the 60 Hz frame budget. Three divider movements showed no reversals. Peak callback gaps during the drags were 84.0, 72.3 and 62.6 ms. On iPhone with iOS 17.5, `list60before` showed no row movement. In `list60after` a tracked row traveled 655 points with no reversal and a 36 ms peak gap. These remain performance issues.

On an 11-inch iPad Air simulator the same three XCUITest divider moves were measured before and after the travel and list changes. The first list movement in `drag75keys` peaked at 16.7 ms. The two remaining movements peaked at 138.8 and 57.5 ms. The longest gap occurred in the final point of the snap. None reversed. The earlier `drag74before` run showed gaps of 43.9, 133.8 and 80.7 ms across the same three gestures, including the release. In `drag78`, the maximum gaps were 53.5, 52.1 and 55.6 ms. All three reached the expected position without reversing. The combined results do not meet the 60 Hz target consistently.

In the menu86 Undo flow, the horizontal editor slide had a 16.67 ms maximum gap on iOS 18.6 and a 16.93 ms gap on 17.5. Neither reversed. The iPad detail stayed fixed horizontally. Larger gaps occurred in composition and list transitions. Samples for list views that disappeared behind the phone editor include periods off screen.

During delayed reads, horizontal editor moves had no reversals. Peak callback gaps were 90.64 and 153.25 ms on iOS 18.6 (read96-d) and 167.61 and 35.26 ms on iOS 17.5 (read98-legacy). In read96-pad, editor geometry was fixed and the largest callback interval was 330.21 ms. These Debug gaps include setup time. They require separate verification in a Release build on a device.

In the retry and Undo flow, the frame harness detected 21 moving row windows on iOS 18.6 (flag102-after), 22 on iOS 17.5 (flag102-legacy) and 31 on iPad (flag102-pad). Peak gaps were 172.13, 140.12 and 232.46 ms respectively. The 18.6 phone had one non-monotonic row window. The probe did not separate the system swipe action from the list changes. This sample did not meet the 60 Hz target consistently.

Staging long lists in windows reduced a multi-second stall on the 6,000-note fixture. Runs `scale30` and `scale31` still showed occasional stalls of hundreds of milliseconds during setup. Inspect cold and warm opens separately. The probe did not isolate every system toolbar, context menu, compose button or swipe action. Those tracks need separate measurements. Check Reduce Motion, accessibility text sizes and high refresh rates on hardware.

The settings recovery and compose repeat on iOS 17.5 recorded 5,669 samples with 62 of 76 moving windows over budget. On iPadOS 18.6 the settings and inspector repeat recorded 50,152 samples with 147 of 320 moving windows over budget. Neither trace showed a reversal. The phone AutoGit recovery test recorded 2,355 samples with all 40 moving windows over budget. These simulator results leave the motion target open.

While composing and inserting the link, the frame probe collected 1,086 samples on iPhone 18.6, 1,336 on iPhone 17.5 and 4,915 on iPad. Respectively 27 of 27, 24 of 24 and 37 of 38 moving windows exceeded the callback budget. Three iPad pane height tracks reversed by 14.63 points during keyboard presentation. The phone traces had no reversals. These runs did not exercise the floating action button, a swipe or controlled loading.

## Local upgrade compatibility

A separate iPhone 16 Pro simulator ran the packaged executable against a disposable interrupted Git checkout. An incoming file had already been written, a tracked executable had lost its disk permission, and a local note still needed syncing. The app finished the checkout on launch. HEAD and the index matched the target, the executable mode survived, and the existing addition kept its inode. All four notes matched their expected bytes. This check covered local Git recovery without a remote account.

Two fresh Simulator containers ran the packaged Release executable with disposable data in the [mobile storage layout](../README.md#testing-vault-links-after-an-import). The iPhone registered the original Tolaria Vault in place. The iPad opened the correct vault from a valid backup when the primary catalog was unreadable. A cold link to a second vault with the same relative note path opened the correct heading and retained the new selection on relaunch.

The React Native catalog parser at `b258dfdb1` read the resulting catalogs. All nine note and attachment files across the two containers matched their initial checksums. The iPad retained both aliases, both directory entries and the valid backup. Neither import created a starter. The UI test launched the app with the URL. The external system confirmation sheet was not tested through completion. These exercises do not cover a signed in-place binary upgrade.

## Full suite observations

The three iOS 17.5 runs had two process exits and one test setup error. In the first run the app restored Alpha after relaunch and exited during an accessibility query in Settings. On retry the test started in Alpha and only read the picker's value. The system had put the selection in the label. The corrected test reads both, resets Stable and passed from either starting state. On the third run the app exited while opening a new note, before any text entry. Both crash stacks show a null address in system logging code, reached from XCTest automation and UIKit respectively. The cause remains unresolved. A subsequent focused run passed both a failed preference write with relaunch and the compose case.

The iOS 18.6 phone Undo test passed after two 60-second waits for an animation notification. During the full Debug runs, a separate check isolated visible horizontal slides spanning at least 100 points over five or more consecutive moving samples. None reversed beyond the harness tolerance. Three of seven iPad inspector slides and none of thirteen iPhone 18.6 editor slides met all frame criteria. Peak callback gaps were 72.08 ms for those inspector slides and 232.69 ms for those editor slides. Check Release performance on hardware.

The packaged Release app passed the three focused checks for the channel preference, property editing and folder creation on all three simulators. Each installed executable matched the archive. This exercise used the development identity and excluded the Debug recorder. It does not resolve the failures in the full 17.5 runs.

## Editor checks after the full runs

The current suite contains 30 cases. Two new cases exercise the first tap on an unfocused link and on a plain heading. After the caret fix, I ran the following focused checks. The full runs above used the previous editor.

| Simulator | Debug cases passed | Packaged Release cases passed |
| --- | ---: | ---: |
| iPhone 16 Pro · 18.6 | 6 | 2 |
| iPad Air · 18.6 | 7 | 2 |
| iPhone 15 Pro · 17.5 | 6 | 2 |

The Debug cases covered property form focus, ending bold text, creation and reopening after termination, first-tap typing in a link and a heading, and task list continuation. The iPad run also moved the divider through the available pane layouts with an active draft. In all three isolated containers, the restored link matched the original Markdown and the test character was inside the heading with the body unchanged. The phone on 18.6 ran before the final test assertion that checks the first nonempty line. The installed app executable stayed identical across the test rebuild.

Both first-tap cases then passed using the extracted Release app on all three devices with the final assertions. The installed executables matched the ZIP. These focused passes leave the earlier 17.5 crashes unresolved.

In the focused Debug runs the editor's longest callback gaps were 243.58 ms on iPhone 18.6, 185.50 ms on iPad and 348.72 ms on iPhone 17.5. The probe recorded reversals on row tracks and during height changes. These measurements include keyboard transitions and simulator overhead. They do not prove smooth device performance.

## Release checks outstanding

- Verify iOS 26 navigation, materials, transitions, the full icon catalog and the scheme-driven UI tests with a matching runtime. Check physical phone and tablet, external keyboard, VoiceOver, compact multitasking and the oldest deployment target.
- Follow the [signed upgrade and recovery plan](SignedUpgrade.md). Rehearse a signed upgrade with backed-up disposable data, including the vault catalog, Keychain, Files bookmarks, a deferred write and a pending conflict. Verify real provider revocation and reconnection, real GitHub authorization, private clone, network recovery and push.
- Check consent changes, symbolication and diagnostic delivery under an approved release configuration. The optional crash driver compiled against the pinned SDK in an isolated local build. Its delivery path has not been exercised.
- Validate a signed distribution and rollback path. The current Stable and Alpha preference does not install a new native executable. An Expo update cannot carry the Swift app. No production cutover, TestFlight submission or channel change was made.
