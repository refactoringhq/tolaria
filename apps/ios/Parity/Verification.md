# Native iOS verification

The [capability map](README.md) compares the app with Tolaria Mobile at `b258dfdb1`. The following checks apply to the development app on `mobile-native-ui`. They cover selected paths through the 214 requirements. Every path still needs its own acceptance evidence before the native app can replace the installed client.

## Local checks

| Check | Result |
| --- | --- |
| Swift document, storage and workspace package | 498 tests passed. Included draft recovery during concurrent edits, interrupted writes, folder operations, properties, preferences, links, history, Markdown, exports and coordinated Files logic. |
| Swift Git package | 73 tests passed using disposable repositories. Included branch history, merges, conflicts, exclusions, private files and stale upload approvals. |
| Existing React Native app on this branch | Lint and typecheck passed. All 2,777 tests passed with `VITEST_MAX_WORKERS=2`. |
| iOS app | Xcode 26.3 on macOS 15.6, iOS 26.2 SDK, arm64 simulator Debug and Release, unsigned arm64 device Release. The direct-target [build instructions](../README.md) exclude icons on this host. |
| UI tests | Swift UI test sources typechecked. Xcode could not select the 18.6 runtime for the scheme. The runs below used accessibility input and simulator screenshots independently of the XCTest runner. |
| Localization | Verified 21 locale catalogs against 1,432 English keys, including 47 additions. Visual review used English. |

## Simulator runs

All exercises used isolated development containers, disposable vaults and iOS or iPadOS 18.6. Screenshots, Markdown snapshots, transfer logs and recordings stay outside the source tree. No account credentials or existing customer vaults were used.

- **iPhone 16 Pro** — Switched vaults, created a local vault, opened Settings and the GitHub connection panel, composed a note with a task, checked it, edited a property and reopened the document. Checked title changes and inbound links, move and undo, cancellation, smart punctuation and redo. Compared saved bytes and restored content on disk. Followed internal links and previewed a PDF. Backgrounding during a plain-text edit preserved CRLF line endings. Checked the system Find and Replace panel. Deleted a text file from its own command palette and used Undo to restore identical bytes. In source mode, Return accepted the suggested wikilink and the exact path was present on disk.
- **Git working copy on iPhone** — Made a local commit and checked its ID. A pull gesture with pending edits in manual mode requested a commit. Renaming a previously ignored file required explicit review before committing it. Checked the working tree, index and branch head without contacting a remote.
- **iPad Air 11-inch** — Exercised portrait and landscape, sidebar changes, text reflow, touch and keyboard selection, reading mode, task checkboxes, Type configuration, list filters, visible fields, inspector opening and dismissal. Replaced an open file externally, continued editing and verified that Keep Both preserved the incoming and local contents independently.
- **6,000 notes** — Tested cached selection, scrolling beyond the first window, note history, property gestures, link aliases, link following, icon persistence and list preferences across a restart. A separate delayed-start run exercised selecting a cached note before live indexing completed.

## Recovery regressions

- A failed catalog write after checkout left a copy outside the vault list. Repeating the operation now reuses a matching completed checkout. Tests cover a missing copy, an incomplete download, a different remote configuration and a later deliberate removal from the vault list. A recovered checkout does not advance the last successful sync.
- A previewed file replaced at the same path could be moved. Both move and delete compare the original preview with the file fingerprint. Tests verify that rejected actions leave the new content and inbound links alone.
- Atomic writes changed the file creation date, which moved notes in views sorted by Created. Tests now preserve a backdated local file across a draft write, a journaled revision and Undo. Restoring timestamps is best effort. A provider, interrupted recovery or a Git checkout can still supply a different creation date.

## Motion and responsiveness

Debug display-link samples were analyzed with the TOL-339 frame checks. In the `pad45` portrait run the list and editor stayed fixed across 678 samples. Both inspector slides met the 60 Hz threshold during motion. The complete windows failed with peak gaps of 93.85 ms before opening and 78.41 ms before closing. The first editor sample followed a 601 ms gap. The comparison build `pad43` recorded 165 ms and 180 ms respectively. These samples measure callback spacing. They do not measure touch latency.

Staging long lists in windows reduced a multi-second stall on the 6,000-note fixture. Runs `scale30` and `scale31` still showed occasional stalls of hundreds of milliseconds during setup. Inspect cold and warm opens separately. The probe did not isolate every system toolbar, context menu, compose button or swipe action. Those tracks need separate measurements. Check Reduce Motion, accessibility text sizes and high refresh rates on hardware.

## Release checks outstanding

- Verify iOS 26 navigation, materials, transitions, the full icon catalog and the scheme-driven UI tests with a matching runtime. Check physical phone and tablet, external keyboard, VoiceOver, compact multitasking and the oldest deployment target.
- Rehearse a signed upgrade with backed-up disposable data, including the vault catalog, Keychain, Files bookmarks, a deferred write and a pending conflict. Verify real provider revocation and reconnection, real GitHub authorization, private clone, network recovery and push.
- Check consent changes, symbolication and diagnostic delivery under an approved release configuration. The optional crash driver compiled against the pinned SDK in an isolated local build. Its delivery path has not been exercised.
- Validate a signed distribution and rollback path. The current Stable and Alpha preference does not install a new native executable. An Expo update cannot carry the Swift app. No production cutover, TestFlight submission or channel change was made.
