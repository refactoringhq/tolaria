# Native iOS verification

The [capability map](README.md) compares the app with Tolaria Mobile through `498746c8f`. The following checks apply to the development app on `mobile-native-ui`. They cover selected paths through the 218 mapped requirements. Every path still needs its own acceptance evidence before the native app can replace the installed client.

## January studio comparison

The [device map](StudioParity.md) compares `refactoringhq/tolaria-ui` at `b5c0ff9` with the native target at `5f7f54aba`. It links 132 phone and 133 tablet destinations. The [action inventory](StudioCapabilities.csv) is the original source audit. Keep that baseline intact when recording later acceptance.

On 2 January 2027 the starting revision passed 1,440 Apple-platform Swift tests and eight focused UI tests with Xcode 27.1, iOS 27.0, an iPhone 16 Pro and an iPad Air 11-inch M3. Twelve paired screenshots exposed the largest differences in Browse, Settings, list density and narrow metadata. These results precede the studio edits.

For the first studio changes, Linux checks covered 2,808 shared mobile tests, lint, type checking, 21 locale catalogs and focused Swift suites. Regressions covered UTF-16 block offsets, incomplete frontmatter, slash insertion and cancellation, alias collisions, empty relationships, 10,060-note Favorites ordering, bidirectional swipes and pane limits. Eight link-edit fixtures preserved bytes across save, reopen and undo. The existing body writer normalizes mixed line endings to the header style after editing. This pass did not change that policy.

The next paired comparison covered 19 native and studio views. The landscape 1,180 × 820 iPad layout matched the target at 216, 316, 362 and 286 pt. The portrait inspector was 282 pt versus the studio’s 310 pt. The phone + matched its 54 pt size and position. Six ordinary rows fit above Search, compared with seven in the studio. Six of eight focused UI tests passed. The two Copy Markdown attempts matched an invisible command. A separate iPhone long press reproduced a presentation loop and the picker titles were missing in Settings. The follow-up addresses these with a direct compact sheet, explicit icon-and-text labels, denser rows and visible menu targeting.

After adding on-disk export revalidation and the incomplete YAML guard in All Blocks, Xcode build-for-testing and all 1,300 core Swift tests passed. The 1,300 count excludes the separate Git and workspace-access packages. The two test vaults retained all 44 fixture hashes. The next build passed 1,303 core tests and five focused UI checks. The long-press presentation loop stopped, Settings showed picker labels, and seven Inbox rows cleared Search on both devices. Command-2 and Shift-Command-F worked in the tested scenarios. Full clipboard readback and sustained Shift-Command-I still require separate checks.

### Follow-up on both simulators

All comparisons below use isolated fixtures on the same iOS 27.0 simulator pair. The v-numbers identify local test snapshots. They are unrelated to signed preview build numbers.

| Snapshot | Evidence | Remaining work |
| --- | --- | --- |
| v22 | 1,373 core, 98 workspace and six focused UI tests passed. Restore as a copy created a separate Markdown file on each device. The originals matched their prior bytes. Ten matched screenshots covered Inbox, Browse, Settings, editor and Properties. | The iPad switcher overflowed, Quick Find wrapped, and the phone Browse and inspector rows needed tighter spacing. |
| v23 | Xcode build and 1,575 package tests passed across core, workspace and Git. Nine of twelve simulator checks passed. Both devices passed two-page PDF controls, scrolling and cancelling export folder selection. The iPad exported-note search wrapped. Landscape sidebar and Properties checks passed. | The iPhone Share item was below the visible portion of the menu. Two iPad filing checks waited for an exact Inbox bar title even though the count was visible. |
| v24 | All 1,581 package tests passed. | Xcode caught a missing return in the inspector filename button. No UI acceptance on this snapshot. |
| v25 | Xcode build passed. 1,587 of 1,589 package tests passed. | Two Undo continuity regressions reproduced in isolated tests with overlapping flags and immediate Redo after a retry. |
| v26 | All 1,591 package tests passed. Five of seven UI checks passed, covering phone PDF search, both iPad filing modes and the scratch editor on both devices. Six matched pairs covered Browse, Properties and Settings. | Vault content dismissed itself on both devices. Recordings show it opening and closing before a second tap. The filename test lacked its fixture. |
| v27–28 | v27 built and passed 1,405 core tests including a 100-file batch after a draft edit. The v28 trim helper extraction passed a focused Linux test. | v27 received no separate UI rerun. |
| v29 | 1,610 of 1,611 package tests passed. | The Unicode test fixture did not preserve distinct path bytes on macOS. Xcode rejected counting an element as a query. The follow-up constructs raw tree bytes and uses a matching query. No UI run on this snapshot. |
| v30 | Xcode build and all 1,612 package tests passed. Seven UI tests passed, including Settings cancellation, CSV background discard, landscape checks and failed comparison reads. | XCTest recorded nine failures, four interrupted on iPad. Reset was under the keyboard on both devices. CSV read the old value and Pulse missed the Sync menu item. Three comparison scenarios stalled. See the separate manual results below. |
| v31 | Build passed. All 1,628 package tests passed after one timing-sensitive retry. | Simulator installation delays prevented UI execution. The original 23 phone and 21 tablet fixture hashes matched after cleanup. |
| v32 | The combined v33 Mac build includes this increment. Focused Linux probes passed for 16 reversible list edits and 64 search, preview and header checks, including a 5,000-note query. | No standalone simulator run. Reset now precedes the field, Workspace appears earlier in iPad Settings and the CSV and Pulse tests use a narrower path. Check these flows separately in a running app. |
| v33 | A separate unsigned Xcode 27.1 build-for-testing passed on the Mac. All 1,656 package tests passed, including 1,463 core, 95 Git and 98 workspace file tests. | A direct iPhone capture shows seven Inbox notes. The separate UI runs timed out under heavy load on both devices. No automated interaction passed in those runs. |
| v34–36 | Both unsigned builds passed. v34 passed 1,480 of 1,481 core tests, 95 Git and 98 workspace tests. v36 passed 1,485 of 1,486 core tests, including all 11 targeted link checks. Four reverse moves restored the original bytes. An additional fixture checked serialized Undo. | The same regression failed twice. Apple’s file type lookup treated Sample.app as a file, allowing a folder whose contents the index would skip. No push of this revision on its own. |
| v37 | The directory-specific lookup passed all five focused folder safety tests and 1,486 of 1,486 core tests. Xcode 27.1 built the unsigned simulator app and tests with zero compiler errors. | The 95 Git and 98 workspace tests were unchanged and last ran on v34. The package totals span those two runs. |

Two manual iPhone checks on v30 completed the paths that XCTest could not verify. Editing B2 from 24 to 25 recalculated B4 and C4 to 43 and 86. After Save, termination and relaunch, the grid and raw editor matched. The file differed by one byte and retained both formulas, all four CRLF endings and the final newline. In the local Git fixture, Sync → Pulse showed both commits and the two committed versions of Harbor.md. The dirty working copy stayed out of the preview. The index, working copy, history and remote configuration were unchanged. This check used no network or private repository.

The focused Linux editor harness exercised 106 tests and 92 Markdown round trips. It includes a caret inside inline code, a linked image, a URL with nested parentheses, a selected note alias and cancellation of source insertion. The shared writer probe uses a stand-in for file coordination on Linux. Only Apple tests exercise NSFileCoordinator.

The 282 pt portrait iPad inspector keeps the outgoing list width to preserve editor line breaks. Studio shows 310 pt. The narrower rail has less space for secondary labels. Hosting, account, invitation and device-dependent checks remain separate. The branch dashboard remains disabled at the owner’s request.

Recheck the following on the disposable Apple targets before accepting the changes.

- Use the same vault on both devices. Capture Browse, its create menu, Inbox, a selected note, Properties and Settings. Check long translated names, large type, right-to-left layout and dark appearance separately.
- Use well-formed and incomplete YAML fixtures. Avoid exposing the header in previews, search or All Blocks. Run `NoteExportTests` with an externally replaced file and `CopyMarkdownFlowTests` on a disposable device. The latter uses a device-local, expiring clipboard item.
- Try both swipe directions and a long press on a different row with unsaved edits open. Verify active text, selection, Undo and draft state. Use at least two favorites to exercise manual, filtered and alphabetical order.
- Run the hardware-keyboard Tide fixture for typography and Find, plus the inspector shortcuts. Check divider reversal and snap distances on a wide iPad and in a narrow split. Record skips and exact simulator versions.

### Organize, search and recovery

Use a fresh disposable vault per case. The launch flags below enable the corresponding tests and assume matching fixture contents.

- **First note and collections**. Set `TOLARIA_EMPTY_INBOX=1` for a vault with no notes except type definitions. Check compact iPhone, a narrow iPad and the first-note actions in a wide detail column. Open More → Organize. Try Select, filter and sort, fields, a template, folders, saved views, types, favorite order, edit history and Bases. With `TOLARIA_BASES_FIXTURE=1`, include a Markdown note and `Books/Reading.base` with a table view ordered by `note.status`. Turn discovery on, follow the note, relaunch, switch it off and byte-compare the Base.
- **Quick Find**. Use a query without results, test broader scope and create from query, then open All commands. Switch between a relationship and the filter panel. Retain the query across Cancel. In a separate vault with `TOLARIA_REPLACE_FIXTURE=1`, put `Friday48 twice Friday48` in A.md and `Friday48` in B.md. Check three matches. Deselect B, confirm and Undo once. Force the first list refresh to fail. Retry must read back the result without applying it again.
- **Boundaries**. Replacement scans exact, case-sensitive, single-line matches in eligible Markdown bodies, including code, links and headings. It leaves filenames and properties alone. The review rejects batches above 100 notes, 500 matches or 8 MiB of combined source and result. A changed line is limited to 4,096 UTF-16 units. Check BOM, mixed line endings, joined emoji, hidden notes, archived scope, malformed headers, type definitions and attachments.
- **Interruption**. Stop between two exchanges. Move the first note in Files and edit the second independently. Reopen and verify existing work before attempting another write. Repeat for Undo and Redo. Under Settings → Support → Recovered changes, export an earlier copy and a displaced write over 8 MiB. Check the exported bytes after changing the underlying note. Purging one note must preserve a sibling’s recovered content.
- **Local history**. Compare two saved drafts. Cancel, restore a copy, then confirm Restore this version on an eligible note. The displaced text must remain readable. Replace the file with identical bytes during preview and check that confirmation refuses it. This uses the local history chain. Git revisions have their own workflow.
- **Links**. In the starter vault, long-press a labeled link and choose Change target. Search by alias, select a note and verify Cancel and Undo independently. Repeat in source mode with YAML, an escaped label, a heading containing a colon, an ambiguous filename with a literal hash and an inline table.
- **Folder access**. Use the existing disposable Files fixture for `LocalFilesTests.testRenewAccessToTheSameFolderFromSync`. Confirm that choosing the original folder restores access, preserves pending edits and opens no second vault. Check the same name on another folder, damaged grants, a revoked provider and a switch during authorization. Normal scheduling can resume after the panel closes.
- **Account**. Check Welcome → Sign in and Settings → Account. Verify that working locally, Privacy and canceling a browser handoff work without a session. The seven links open the browser. Account challenge, passphrase recovery, invitation and revocation tests require disposable accounts.

The isolated simulator harness used inert models and local files for runs 53 and 57. Each captured Sync, selected files, empty Inbox, Account, a Quick Find miss and a two-note review on both devices. The first iPhone sheet hid the local commit button. Run 57 showed both actions and the hint without scrolling. The tablet used two columns but still left excess space, and the replacement comparisons stacked inside a compact sheet. The follow-up adjusts the Git presentation and measures comparison width directly. These component captures verify layout only. They exercise neither browser authentication nor remote publication.

Run 56 exposed 15 failures on the system `/var` alias. Run 60 passed all 1,634 core tests with Xcode 27.1 and built for simulator testing. It still used a file lease unavailable in the app environment. The follow-up retains private copies after history expiry until the app observes a decrease in system uptime, then rechecks each copy before cleanup. This can delay removal across launches. A changed copy or a stranded version stays available. A missing parent can still require restoring the directory before reopening. Verify disk pressure, reboot, file providers and accessibility on hardware.

Run 62 passed 1,642 core tests. A simulator-only build captured ten native screens per device, including Organize, search with and without results, the replacement form and folder reconnection. The iPad commit sheet uses two compact columns and the iPad replacement review shows the two versions side by side. The trailing Work chip was clipped and the iPad organizer showed the underlying detail controls through the sheet. The follow-up measures available space for filter labels and uses an opaque grouped background. This run used synthetic fixtures with external operations disabled.

Run 64 passed all 1,654 core tests and built for simulator testing. Check Trash after renaming B to C and A to B, then deleting B. An open writer to the original B must still be recoverable. Repeat after reusing a path for a different file with identical text. A folder replacing A.md during an interrupted exchange must allow recovery without touching its children. Simulate an interrupted history cleanup before a retirement marker is scheduled. Confirm that only unexpected or stranded writes are visible and that a subsequent sweep leaves them alone.

Run 65 passed all 1,666 core tests on macOS and the unsigned simulator build. In More → Organize → Edit history, check the empty state, create a folder, move a note and use Undo. Compare Latest changes and Undone with the next action on each stack. Change the working file or save a draft before tapping. The action must refuse a stale selection. Reopen after a pending write and verify that reading history alone never advances recovery.

Run 66 passed all 1,669 core tests and built for simulator testing. The follow-up also checks a narrower stale action. Delete two notes together, open the history, purge just one note and try the earlier Undo target. Require a fresh review of the remaining note. Test a replacement followed by renaming or organizing the note, archiving 100 unrelated notes and archiving the original with a sibling. Reopen, Undo the whole sequence and Redo it. Replacing the same file with identical bytes outside the app must still refuse Undo. Earlier builds may have already lost the evidence needed for a safe replay.

Run 70 (`resume70` on top of `1ab287546`) passed all 1,902 Apple-platform Swift package tests on macOS with Xcode 27.1 (`1,678` `TolariaCoreTests`, `126` `TolariaGitTests`, `98` `TolariaWorkspaceFilesTests`) and the unsigned `xcodebuild build-for-testing` for `generic/platform=iOS Simulator` with zero warnings in changed or new files. New coverage includes `GitPulseRestoreTests` (5/5, including embedded NUL bytes past the 8 KB libgit2 prefix, branch movement, staging and index flags), `PulseReplacementTests` (5/5, including synchronous pre-publication rollback when the checkout changes while waiting for the writer), `PulseVersionHistoryTests` (2/2), `NativePDFTests` (5/5, verifying A4 `595 × 842` and US Letter `612 × 792` dimensions and repagination) and `ExportFolderTests` (3/3, verifying per-vault isolation and reset). Disposable iOS 27.0 simulator runs on iPhone 16 Pro and iPad Air 11-inch (M3) passed `QuickOpenControlsTests`, both `HostedAccountFlowTests` methods (including `testInvitationGuidanceKeepsTheSharedInboxAndAccountInTheBrowser`), `FilePreviewTests/testExportedPDFSearchWrapsAndLeavesTheNoteUnchanged` (post-starter-vault) and `SettingsSupportFlowTests/testExportFolderKeepsAskingAfterCancellingThePicker` (iPhone). Direct inspection of the extracted iPhone and iPad screenshots confirmed `"Filters"` stays labeled (`>50 pt`) and `"Relationships"` compacts cleanly without `"Relat…"` truncation on iPad, the `A4` / `US Letter` paper selector renders cleanly on both devices, and `Invitations and access` expands cleanly on both devices. `DraftExportTests` (`TOLARIA_COMPOSE_SAVE=1`) and `GitPulseFlowTests/testRestoreConfirmedRevisionAsALocalEdit` (`TOLARIA_OFFLINE_PULSE_FIXTURE=1`, `TOLARIA_OFFLINE_PULSE_RESTORE=1`) still require their opt-in fixture runs on simulator/device.

### Manual Git fixtures

- Run `SelectedCommitTests` with `TOLARIA_SELECTED_COMMIT_FIXTURE=1` in the UI test runner. Use only a disposable local clone with AutoGit off, no staged files and exactly two changed notes. Commit `Harbor.md` containing “First harbor”, then change it to “Second harbor” and edit `Inland.md`. Check the preview and choose only Harbor. Commit and sync must be unavailable. Reopening the picker must show only Inland. Check keyboard navigation and a narrow iPad split as well as a large sheet.
- Use `GitSelectedInitialTests` for the first commit in an empty clone and `GitSelectedBlobTests` for the consent and content race. `GitSelectedRecoveryTests` simulates interruption before and after branch publication. Verify refusal to overwrite an unrelated lock, index, pre-staged change or changed working file. In `SelectedFolderReceiptTests`, check the remaining paths after a partial folder move. A late edit must keep its badge.
- The Mac ran 121 Git tests and 1,581 core tests in the combined fifty build, including the Quick Find work in progress. The unsigned build for testing passed. The Git destinations were disposable local repositories. The tests simulate persisted crash states. They do not prove physical termination at every filesystem boundary. Real private GitHub authentication, push, recovery and signed migration remain separate checks.

### Setup, import and image fixtures

- All 1,572 core tests and the unsigned simulator build passed on the Mac at library48. An additional unsigned build at library49 passed with the revised Inbox date spacing and introduction. Both iPhone Welcome replays used the same disposable Personal vault. Its 23 file hashes and 29 path permissions stayed unchanged. The second capture matches the Studio heading wrap and places Get started at roughly 687 pt from the top at 402 pt wide. The safe area, text metrics and secondary actions still differ. The replay offers a tour and GitHub sign-in. Test first launch with sample notes and the iPad sheet separately.
- Check a blank install and an existing checkout separately. Replay from Settings → Help. Inspect capture, Properties and Quick Find focus in portrait, landscape and a narrow iPad window. Use `ThingsInteractionTests` and check Reduce Motion and enlarged text separately.
- For `MarkdownImportFlowTests`, set `TOLARIA_IMPORT_FIXTURE=1` in the UI test runner. Use one unlinked, non-Git disposable local vault with just `Kitchen garden.md` containing “Original garden”. In its sandbox under `Library/Caches/MarkdownImportFixtures`, add `Kitchen garden.md` with heading “Balcony garden” and body “Mint and basil.” and `Launch meeting.md` with heading “Launch meeting” and body “Invite the team.” Use a blank line after the heading. Exercise the real picker cancellation and the simulated failure after copying separately.
- Import accepts up to 100 readable UTF-8 Markdown files, 2 MiB per file and 8 MiB total. It copies into the vault root, retains source bytes, numbers collisions and keeps Git imports behind the private-file check. Change a source during review, try the other Markdown extension during recovery and remove the first copy after the second rename. Confirm earlier unrelated changes and their Undo stay available.
- On the Mac all four new boundary cases first failed. At v46a they passed along with all 1,571 core tests. The unsigned simulator test build also passed. This leaves real file-provider interruption, picker access, link continuity after import and large-vault responsiveness to exercise on device.
- For `TrashSelectionFlowTests`, set `TOLARIA_TRASH_SELECTION_FIXTURE=1` in the runner. Start with two unfiled notes, `Spare.md` with “Spare headlines” and “Pay attention today”, plus `Other.md` with “Other” and “Planning”. Check a body match for “attention”, reset, select all and restore. Repeat with a collision after the first restore. Verify a search for a deleted note never appears in Quick Find recents.
- On the disposable Buoys.png fixture run `FilePreviewTests`. Check the 200% and Fit controls after pinch, double-tap and rotation. An invalid image must offer Retry and preserve export. Verify file and source note bytes after closing.

### Trash, move and filter fixtures

- Use `TOLARIA_TRASH_FIXTURE=1` in the UI test runner on an isolated local vault with one Inbox note named `Spare.md`. Start with empty Trash. Use the same Markdown as the phone’s “Spare headlines” sample. Confirm the lightweight list, the iPad split detail, read-only rendering, cancel on permanent deletion and Restore. Check a VoiceOver action and a swipe separately.
- Repeat on disk with a BOM, CRLF and emoji. Create an unrelated note with the original name while the item is in Trash. Verify the proposed sibling before restoring. Move the original folder away and confirm that the proposed root-level copy needs approval. An interrupted restore must not silently overwrite an unrelated file.
- Trash applies to explicit Markdown deletions made in this version. Discarding an unused new draft, removing an attachment or receiving a sync deletion does not put a note there. Retention uses the existing per-vault operation archive outside the working copy. A retained item can outlast the 100-entry Undo stack. Removing that local checkout can remove its history. No time-based deletion policy is assumed.
- For `SelectionMoveFlowTests`, set `TOLARIA_SELECTION_MOVE_FIXTURE=1`. Put `Apple.md` and `Berry.md` in Inbox, plus filed notes `Full/Apple.md` and `Trip/Keep.md`. Check the occupied folder, cancellation, retry and Undo. After interruptions, compare both notes and inbound links with their original bytes.
- Run `QuickOpenFacetFlowTests` on an untouched starter vault in English. Search for AutoGit, filter by Has parent and `onboarding` equal to `8`, then change to Unlinked. Reset must retain the query. Try a large vault and a hardware keyboard separately.
- v38 hit a compiler timeout while sorting archived items. v39 passed all 1,502 core tests after simplifying that expression. The first two folder-purge regressions then failed on the Mac. Undo lost access to a photo and a sibling note. v40 passed both regressions, all 1,529 core tests and the unsigned simulator build.
- v41 passed 1,530 core tests and the unsigned simulator build. Two iPhone 16 Pro frames recovered from the XCTest recording show Browse with Trash at zero and the seven-note Inbox. At a 402 pt reference width, Browse starts about 8 pt lower than the studio and has an additional Files row after Trash. The earlier group in Inbox begins about 10 pt higher. The run stopped under host load before selection and Quick Find. All 23 fixture file hashes were unchanged. This is partial visual evidence only.
- v42 passed 1,538 core and 98 workspace tests on the Mac. Both new regressions first failed on v41. The second file of an interrupted deletion was removed in the replacement vault and purging a note prevented Undo of an independent earlier change.
- Use `TrashHistoryTests` to check Redo after deleting a restored copy permanently, folder history with surviving siblings, an external write at a moved destination, a replaced vault during link rewriting and the same name reused by another note. The first four cases failed against v42. v43 failed to compile because a restore helper was missing.
- After restoring that helper, the fifth test reproduced the independent note disappearing from Redo. v44 followed the restored note through moves and deletions. The Mac passed all five regressions, all 1,543 core tests and the unsigned simulator build for testing. The 98 workspace tests last ran at v42. The workspace sources did not change after that run.

### Quick Find, selection and editing fixtures

- Add two notes with headings Search active and Search archived. Insert 400 characters of body text and a final line containing JuniperQuartz in each. Set `_archived: true` only in Search archived. Search both scopes and press Return. Add ZephyrLookup and ZephyrLookup companion to try immediate Down and Return. The results must match the new scope and query.
- Star and unstar a note whose opening and closing `---` lines have trailing blanks. Check for a single header, no leaked YAML in Quick Find and preserved line endings. Repeat with empty padded headers, CR followed by a new blank body line and a body beginning with a thematic break. Unclosed headers must not become searchable.
- In a mixed Inbox, use Select All, Clear, Star and Undo. Repeat with filtered results, an unrelated visible editor and a modified draft. Existing favorites must keep their positions.
- Edit a nested group in a saved view. Compare the count and first three results with the full sorted list. Change a type's label and template, then cancel. For Tab and Shift-Tab, test multi-row tasks with blank separators, header-to-cell focus and leaving a table at either end.

### Folder previews, links and view defaults

- Use the [Field fixture](#folder-names-links-and-undo--l40-w22-w23). Hold Field, choose Rename and set the parent to Field notes. Check the proposed path `Field notes/Field` and the linked notes count, then cancel. Delete from both the sidebar and command palette, verifying that the warning includes one note, one file and two folders. The sibling Field notes must remain untouched. Recreate the fixture between write tests.
- Add an unindexed `.env` file before and after opening confirmation in separate runs. Move and Delete must refuse to transfer the folder. Test a missing entry, a symlink and a `node_modules` destination. Never attach a real credentials file to a fixture.
- Use `Guide#Part.md`, `Work/Guide.md` and a third document with `[[Guide#Part]]`. Move Work. The link should still open the literal file. Next move the literal file and check that the link follows it. Check a second move where a new folder name could redirect a partial path. Move a note and a picture under names containing brackets, a hash or a literal percent sign. Verify the parsed token resolves to the same target, then Undo and compare bytes. For Plan.md, put text before `## Plan` with no H1. The URL fragment must jump directly to that section.
- With a Project type present, add a view with `filters: {all: [{field: type, op: equals, value: Project}]}`. Verify the list pencil uses the Project template. A manual type selection wins. Multiple alternatives, unknown types and regex filters must not set an implicit type. The current native rule model treats `folder`, `file.folder` and `path` as properties. Creation never treats that metadata as a path. See the [React Native defaults test](../../mobile/src/screens/tabletWorkspaceCreateDefaults.test.ts) for the earlier behavior.

### Disposable file and comparison fixtures

- Add `Budget.csv` in the fixture root before the index is built. Use UTF-8 with CRLF after each of these four lines, including the last one. Run the three `CSVGridFlowTests` methods from independent copies. Select a range, try dollar, euro and percentage previews, then append a column and compare the raw file. Only the extra separators and explicitly set cell values should change. Changing B2 from 24 to 25 should change B4 from 42 to 43 and C4 from 84 to 86. Check raw formulas, newlines and the unfinished-cell discard across backgrounding. Files over 256 KiB, 500 rows, 64 columns, 5,000 cells or 8,192 bytes per field are outside the grid limits. Formatting is a preview only.

```csv
Item,Cost,Qty
Tickets,24,2
Lunch,18,2
Total,=SUM(B2:B3),=B4*C2
```

- In a disposable local-only Git vault with AutoGit disabled, create two successive revisions of a single file containing `First harbor` then `Second harbor`, with no trailing newline. Change the working file to `Work in progress` without committing. Set `TOLARIA_OFFLINE_PULSE_FIXTURE=1` on the test runner only for that fixture and run `GitPulseFlowTests`. The two committed views should exclude the working text. Leave real repositories and credentials untouched.
- Run `TabletNoteComparisonTests` starting in the iPad Inbox. Verify one editable note, the pinned reference and persistence after switching. Check the same interaction in narrow multitasking and with accessibility text sizes. Failure injection is confined to simulator Debug builds.
- Run the Vault content and file exclusion cases in `SettingsSupportFlowTests` on both devices. The form now uses the Settings navigation stack. The list menu still presents its own sheet.

The studio’s email account, invitations and AI screens require service contracts. GitHub device sign-in only authorizes repository access. Do not infer a hosted account from a stored GitHub name. Local Undo history can include draft discards, whole batches and transfers. Exposing its archive files as independent Trash items could corrupt Undo or restore the wrong note. Verify a separate recovery design before supporting per-item purge. Board, calendar and graph are deferred.

## Things-inspired interactions and screen flow board

On 30 December 2026, four commits (`bdc3427e4` through `15a45e9be`) landed on `mobile-native-ui` delivering the [interactive screen flow board](Prototypes/Tolaria-iOS-Flow-Board.html) and cohesive Things-inspired native iOS interactions across iPhone and iPad:

- **Progressive spotlight onboarding (`WelcomeTour.swift`, `WelcomeTourState.swift`, `SettingsPanel.swift`):** 4-step tour (`welcome` centered card -> `inbox` blue halo + upward pointer card -> `structure` blue halo with localized `Favorites`/`Views`/`Types` counts -> `vaults` capsule halo + `Start Writing`), persisted via `WelcomeTourPolicy.storageKey`, replayable anytime from Settings (`settings.welcomeTour`), forceable via `TOLARIA_WELCOME_TOUR=1`, and suppressed for UI tests via `TOLARIA_WELCOME_TOUR=0` in `ThingsInteractionTests` and the `Tolaria` test scheme in `apps/ios/project.yml`.
- **Floating Quick Find (`QuickOpen.swift`, `QuickOpenBar.swift`, `QuickOpenHeader.swift`):** Moved `.search` from a full sheet to a top-anchored floating `TolariaCard(cornerRadius: 28)` over a softly dimmed backdrop, with a trimmed `UISearchTextField` leading inset (`SearchInput`), a compact horizontal `Inbox / All Notes / Archive` quick-collection strip, adaptive keyboard-aware card height, explicit white `+` icon on the `Create note` empty-state button, and faded `LibraryBar` while open.
- **Dark frosted Compose popover (`FloatingCreateMenu.swift`, `LibraryBar.swift`):** Preserved instant single-tap note creation while adding a guarded `0.35s` long-press (plus soft haptic and accessibility action) that anchors a charcoal frosted creation card directly above Compose in its column (`New Note`, inline `New From Type...` picker, `New Saved View`, `New Folder`), sized to right-align flush with Compose on iPhone, iPad Landscape, and iPad Portrait.
- **Tactile empty states & visual cohesion (`TolariaSurface.swift`, `NoteList.swift`, `WorkspaceRoot.swift`, `CommandPalette.swift`, `StartupRecovery.swift`, `VaultPanels.swift`, `GitHubPanel.swift`, `ConflictComparison.swift`, `InspectorSuggestionRow.swift`):** Shared `TolariaEmblem`, `TolariaCard`, `TolariaEmptyState`, and `NoteListEmptyState` across Inbox Zero, filtered/empty collections, unselected detail, recovery, vaults, sync, GitHub sign-in/device-code pairing, conflict comparison cards, and icon-aligned Properties suggestions.
- **Presentation reliability (`Workspace.swift`, `WorkspaceRoot.swift`, `StartupScreen.swift`, `LibraryBar.swift`):** Fixed an intermittent iOS 27 failure (~22% of runs before `15a45e9be`) where SwiftUI synchronously re-evaluated `body` inside `@Observable`'s `willSet` before `presented` was assigned, permanently missing Quick Find presentation. Writing backing storage (and `presented` side effects) before calling `withMutation(keyPath:)` for `presented`, `createMenuOpen`, and `welcomeStep` and isolating overlays in `WorkspaceOverlays` resolved the miss across all 57 soak runs. Also guarded stale `StartupSession` taps during the `StartupScreen` handoff.
- **Localization:** Added 23 `mobile.native.*` keys to `en.json`, translated via Lara across 19 targets plus Belarusian Latin (`be-Latn.json`), and validated all 21 locale catalogs against 1,483 English keys (`pnpm l10n:validate`).

### Automated checks and reliability soak (`15a45e9be`)

| Check | Environment | Result |
| --- | --- | --- |
| `TolariaCoreTests` (`apps`, including `WelcomeTourTests` 2/2) | Mac mini, Xcode 27.1 (`27A9275`) | 1,253/1,253 passed |
| `TolariaWorkspaceFilesTests` & `TolariaGitTests` (unchanged since `53a536022`) | Mac mini, Xcode 27.1 (`27A9275`) | 98/98 and 89/89 passed |
| `xcodebuild build-for-testing` (`Debug`, scheme `Tolaria`, unmodified) | Mac mini, Xcode 27.1, iOS 27.0 SDK | Succeeded |
| `ThingsInteractionTests` (fresh install, no manual setup) | iPhone 16 Pro simulator, iOS 27.0 | 2/2 passed |
| `ThingsInteractionTests` (fresh install, no manual setup) | iPad Air 11-inch (M3) simulator, iOS 27.0 | 2/2 passed |
| `QuickOpenFileTests` (fresh install, no manual setup) | iPhone 16 Pro simulator, iOS 27.0 | 1/1 passed |
| `QuickOpenScopeTests` (Personal vault) | iPhone 16 Pro simulator, iOS 27.0 | 4/4 passed |
| Quick Find & Create Menu reliability soak (`testFavoriteSearchCanReturnToUnfilteredResults` x20 iPhone, `testFloatingQuickFindAndDarkCreatePopover` x10 iPhone + x20 iPad) | iPhone 16 Pro & iPad Air 11-inch (M3), iOS 27.0 | 57/57 Quick Find opens, 32/32 Create Menu opens passed |
| Localization (`pnpm l10n:validate`) & static analysis (`swiftlint --strict`, CodeScene `cs review` / `cs delta`, local Codacy CLI Lizard/Opengrep/Trivy) | Linux | 21/21 locales (1,483 keys), 0 lint violations, 10.0 on all scorable Swift files, 0 warnings, 0 local findings |

Known cosmetic/untested caveats from this pass:
- In `FloatingCreateMenu`'s `New From Type...` picker, 6 types + `New Type` sit 12 pt clear of the bottom edge; with 7 types, the `340pt` scroll cap leaves `New Type` tight on the edge until scrolled (scrolling and scroll indicators work).
- Rotating an iPad while `FloatingCreateMenu` is already open was not checked (`composeAnchor` is `@ObservationIgnored` and relies on `GeometryReader` layout updates).
- Pre-existing iOS 27 `SearchKeyTests` Command Palette failures (lines 57 & 99) reproduced identically on the unpatched base `53a536022`. Dark-mode screenshots were verified on `e8c17c3b8` (not re-captured on `15a45e9be`), and non-English visual checks, iOS 17/18 runtimes, and physical devices remain open.

## Hardening, visual parity, and performance pass

On 29 December 2026, seven commits (`d9cb6fdf5` through `d3cb428c6`) landed on `mobile-native-ui` covering Files/iCloud/bookmark safety, GitHub/Git recovery, transfer-draft and sync-cancellation cleanup, React Native GitHub App rollback refresh, iPhone/iPad visual parity against the prototypes, and large-vault/editor/split-view responsiveness. All risky storage, Git, and transfer-draft batches underwent independent fresh-context code review before verification.

### Automated checks on Mac mini and Linux (`d3cb428c6`)

| Check | Environment | Result |
| --- | --- | --- |
| `TolariaWorkspaceFilesTests` (`apps/mobile/modules/tolaria-workspace-access`) | Mac mini, Xcode 27.1 (`27A9275`) | 98/98 passed |
| `TolariaCoreTests` (`apps`) | Mac mini, Xcode 27.1 (`27A9275`) | 1,251/1,251 passed |
| `TolariaGitTests` (`apps/ios/Packages/TolariaGit`) | Mac mini, Xcode 27.1 (`27A9275`) | 89/89 passed |
| Shared React Native mobile suite (`apps/mobile`) | Linux, Vitest + lint + typecheck | 2,808/2,808 passed |
| `xcodebuild build-for-testing` (`Debug`, scheme `Tolaria`, unmodified source) | Mac mini, Xcode 27.1, iOS 27.0 SDK | Succeeded |
| `EditorHardwareShortcutTests` (`TOLARIA_HARDWARE_FIXTURE=1`, `TOLARIA_HARDWARE_SAVE_FIXTURE=1`) | iPhone 16 Pro simulator, iOS 27.0 | 7/7 passed (including first-tap and delayed-save cases) |
| `TabletPaneFlowTests/testAccessibilityFollowsTheVisiblePaneInPortrait` | iPad Air 11-inch (M3) simulator, iOS 27.0 | 1/1 passed (`vault.switcher` and `tablet.hideSidebar` both hittable without overflow) |
| Static analysis (`swiftlint --strict`, CodeScene `cs review` / `cs delta`, local Codacy CLI) | Linux | 0 violations, 0 warnings, 0 local findings (server-side Codacy stays disabled for `mobile-native-ui` by owner direction) |

Two pre-existing iOS 27 simulator test-harness differences remain documented rather than masked:
- `ToolbarTargetTests` asserts `>= 43.999pt` height on navigation toolbar buttons, whereas iOS 27 Liquid Glass navigation pills report `36.0pt` on unmodified controls (`tablet.toggleSidebar`, `tablet.toggleList`, `sidebar.settings`).
- `TabletSheetKeyboardTests` (`TypeDefinitionTests`) failed in the iOS 27 simulator run where `app.collectionViews["Sidebar"]`, `type.title`, and the on-screen keyboard button were unavailable without the software keyboard toggle.

### Prototype visual parity audit and re-verification

A disposable `Personal` vault matching [iPhone.html](Prototypes/iPhone.html) and [iPad.html](Prototypes/iPad.html) (`Launch meeting`, `Dolomites in July` with local lake photo and `_favorite: true`, `The craft of editing`, `An inbox for ideas`, `The Creative Act`, `Work/Launch plan`, and typed Phosphor badges) was captured in light and dark mode on iPhone 16 Pro and iPad Air 11-inch (M3) simulators (`iOS 27.0`).

Resolved and visually re-verified across light and dark screenshots:
- **iPad sidebar toolbar & title:** Moved `tablet.hideSidebar` out of `.bottomBar` (where it overlapped `Meetings`) and grouped `vault.switcher` + `tablet.hideSidebar` into one `.topBarTrailing` `HStack` so `[gear-six]` leads and `[folder-open | sidebar-simple]` trail cleanly with no `...` overflow on the 212pt sidebar; sidebar title now shows the active vault name (`"Personal"`) instead of hardcoded `"Notes"`.
- **Sidebar & favorite consistency:** Unified the `Favorites` disclosure chevron inline with `Views`/`Types`/`Folders`, aligned the `Files` row label with `Inbox`/`All Notes`/`Archive`, and standardized filled orange stars (`star` filled) across Sidebar Favorites, Inbox rows, and the Editor metadata bar.
- **Note list previews:** Stripped Markdown and wiki image embeds (`![alt](url)`, `![[file]]`) from snippets so `Dolomites in July` previews its opening prose instead of `!Lago di Braies`, and skipped the opening H1 fallback for image-only notes.
- **Editor & Properties polish:** Started completed-task strikethrough at the text rather than the leading spacer; added a bottom hairline under pinned scrolled metadata; rounded inline editor photos (`14pt` continuous corners); added a `0.5pt` top hairline on the iPhone keyboard accessory bar; gave the compact iPhone Properties sheet a solid `.systemGroupedBackground` to eliminate text bleed; indented wrapped `Filename`/`Created`/`Modified` values under the iPad inspector title column; and replaced the double-boxed Settings Auto-rename icon with a single-silhouette white pencil glyph.

Remaining lower-priority visual or hardware-dependent items still open:
- iPad landscape editing: floating `Search`/`Compose` pill proximity to Inbox rows and the top of the keyboard accessory bar.
- Browse listing empty `views`/`assets` folders and counting `Type` definition files in `All Notes`; prototype `Writing` / `Note List` Settings scope; subtle wikilink underline alpha and blockquote italic/secondary tint.
- Older iOS 18.6/17.x runtime checks, physical hardware motion/large-vault profiling, VoiceOver/Dynamic Type/Reduce Motion sweeps, real GitHub private repo push & iCloud provider interruptions, and signed React Native → Swift upgrade/rollback rehearsal.

## Large vault startup and the first Inbox tap

On 29 December 2026 a fresh clone of `c9caa2fc8` was tested on the Mac mini with disposable vaults. Both local HTML prototypes matched the bundled archive. In each, Personal → Inbox → Launch meeting retained an edit after opening and closing Properties.

- **Cached lists (V05).** With 10,000 newer archived notes and 60 older Inbox notes, the previous preview opened an empty All Notes list. The refreshed cache now opens Inbox with a count of 60. [StartupWindowTests](../Tests/TolariaCoreTests/StartupWindowTests.swift) checks the first 48 paths and total for each primary list after cache reload, the 10,000-item cap, exclusion of body text and delivery of a queued open. Existing caches need a live refresh.
- **Scrolling (L23).** [LibraryWindowTests](../Tests/TolariaCoreTests/LibraryWindowTests.swift) checks the day boundary across expansion. A standalone optimized Swift benchmark on Linux used 10,000 synthetic rows and the same calendar operation. Twenty initial groupings took 590 ms before and 6.7 ms after, with 10,000 and 48 date lookups per pass respectively. This isolates grouping cost. Frame times and memory on devices remain unmeasured. On both the iPhone SE and iPad simulators, the 60-note Inbox expanded to row 60, revealed and dismissed swipe actions, and opened `58.md` while keeping all 10,060 large-fixture files byte-identical.
- **First tap (L30).** On the SE, a single tap on Reef failed before keyboard input. A separate quick tap showed “Loading note…” and then Inbox. Both SE runs and the earlier 16 Pro failure logs produced SwiftUI’s `Update NavigationAuthority bound path tried to update multiple times per frame`. The compact stack now accepts a Back action only when it shortens the route that the workspace is still showing. A late update from the list can no longer dismiss a newly opened editor.

All 1,232 core tests passed with both large-vault changes, including the new large-archive startup regression (which failed four assertions on the baseline before the fix). On the SE, the updated Debug app and UI runner passed both [first-tap and delayed-save tests](../UITests/EditorHardwareShortcutTests.swift) on the first attempt. Tide opened on one tap and Back returned to Inbox. Reef opened, saved “Coral reef” and showed Properties after Shift-Command-I during the delayed save. Quick Reef opening, Command-2 / Command-1 pane switching, Back to Inbox, Back to sidebar and tapping into the 60-note large-vault Inbox on launch all passed without logging the navigation fault. The iPad large-vault check preceded the phone navigation patch; compact iPad multitasking, linked-note Back and physical keyboards remain unverified. Use the [keyboard fixture](#editor-keyboard-shortcuts--l30) with the extra Reef file for the slow-save case. Keep testing the first tap independently from keyboard delivery.

## Mac mini verification after the branch audit

On 29 December 2026 the linked Mac used Xcode 27.1 and the iOS 27.0 simulator. The earlier 18.6 runtime was unavailable. The baseline was a private export of `1050de316` so that local work on the Mac was left intact. The Debug app and UI runner built successfully. The [local runner instructions](../README.md#tests) include the XCTest library paths needed on this host.

The original Mac run had 14 failures in 11 tests. Ten tests involved UTF-8 byte order marks. A new 19-byte Markdown fixture was read as 16 bytes, producing a different digest and a false external-change error on save. The other test rejected a list edit when the same directory URL differed only in its trailing slash. Both failures also reproduced before the preceding six fixes.

The seven changed Swift files matched the checksums for `b2e753e88`. All 1,230 core tests and 85 Git tests passed, including the link, checkout, rename, relationship and literal undo cases. The patched Debug app also built. To repeat the storage checks, run the two Swift package commands in the [README](../README.md#tests). Keep the app plist and locale catalogs in place. The three [fidelity tests](../Tests/TolariaCoreTests/VaultTextFidelityTests.swift) check the index, selection, digest, save, undo and redo, malformed UTF-8 and the React Native JSON contract. A separate Linux check passed the Swift JSON through the React Native parser and changed an existing status without adding a second YAML header. The iOS 17 fallback was exercised in a Swift harness only.

### Editing toolbar and keyboard on iOS 27

On iPhone 16 Pro at the default text size, four of six [shortcut tests](#editor-keyboard-shortcuts--l30) stopped because the system moved Done into a second More menu. Two others stayed in Inbox after a row tap. All five files remained unchanged. At Extra Large text, where Undo and Redo move into the app menu, both the delayed-save and unsaved-property cases passed.

The [toolbar fix](../App/EditorToolbarActions.swift) groups the editing controls on iOS 26 and later, leaving the confirmation button to the system. The iPhone accessibility tree then showed separate Undo, Redo, Properties, More and Done controls at default size. On iPad the controls were already available. All six cases passed on iPad before and after the change. Tapping Undo, Redo and Undo returned the original bytes. Escape dismissed Properties, then four shortcut presses alternated between open and closed.

On iPhone five of six cases passed in the full run with the fix, including the original Guide and Tide toggles. The Reef row did not open the editor on the first tap. The delayed-save test passed on one isolated retry. Preserve this failure when comparing later runs. Check initial Inbox taps during launch separately from keyboard delivery. The earlier iOS 18.6 failures, a physical keyboard, rapid dismissal and narrower split views still need checks.

After relaunch, the five files on each simulator matched the expected bytes. Guide contained “Sea grass, ink”, Beach contained “Beach, Italy” and Reef contained “Coral reef”. Tide and Coast stayed unchanged. Direct Undo, Redo, Escape and repeated Properties toggles also worked on both devices.

### Personal Inbox visual check

The disposable Launch meeting fixtures followed the tracked prototypes. The iPhone Properties sheet showed the filename, Launch plan relationship, unlink control and Add action. In iPad landscape the inspector replaced the sidebar and kept Launch meeting selected. These checks cover the layout and controls. Compare motion, type, margins and interaction under split view and large vaults separately.

## Branch audit after the 509 handoff

The [portable archive](Tolaria-iOS-Handoff-509.zip) contains 218 unique capability IDs. All 218 match the implementation tables. L59 remains experimental and disabled by default. The [React Native revert](https://github.com/refactoringhq/tolaria/commit/d2a35a509) means that row needs a separate comparison when the feature returns.

- **Design.** The archived prototypes match the tracked [iPhone](Prototypes/iPhone.html) and [iPad](Prototypes/iPad.html) files byte for byte. In Chromium, open Personal → Inbox → Launch meeting, open and close Properties, type in the first paragraph and tap Done. Both prototypes retained the edit. The phone sheet expands. In the wide tablet layout the inspector replaces the sidebar and keeps the selected row visible. The 509 simulator images show Tide with different content and appearance. Repeat with matching fixtures before evaluating typography and motion.
- **L30.** The 509 archive records one failure in four shortcut tests on each device. In a Linux Swift harness the shortcut action closed an unsaved property form and ignored input during a delayed Done save. Six of 30 initial cases failed. After the fixes, 32 cases passed including expanded overview rows on both layouts. The harness uses simulated window, controller, editor and task state. It cannot verify delivery, view lifetimes or transitions. The unchanged Tide failure and the iPhone flash are still unexplained. The longest archived iPad callback gap was 4,634 ms across the run and 59 ms for the inspector itself. Record gesture and transition timing separately on hardware.
- **E12 and E17.** A nested note could show a different image or PDF when the vault contained a second file with a matching path under that note’s folder. The focused Linux package passed 24 repository tests and four additional checks. Reopened six links including duplicate filenames, spaces, a hash, a nested attachment and a portable root attachment. The move checks used a memory inventory. Run [VaultLinkResolutionTests](../Tests/TolariaCoreTests/VaultLinkResolutionTests.swift) with coordinated writes on macOS and compare thumbnails with the files opened from the reader.
- **V08.** A focused Swift 6.2.3 Linux check exercised the production catalog and checkout cleanup on disposable directories. Corrupt, missing, pending-only and duplicate-ID catalogs used to permit deletion. Five invalid cases now preserve the checkout and history with zero staging moves. A valid primary permits removal. The check substituted Linux file moves and isolated dependencies for Apple coordination, provider access, caches and journals. Run [CheckoutRemovalTests](../Tests/TolariaCoreTests/CheckoutRemovalTests.swift) on macOS as well.
- **B03 and E14.** In a two-column table with a link in the first cell, change its label to `A|B`, reopen it and remove the link. Verify the cell still contains the literal pipe, the adjacent cell and line endings are unchanged, and the table renders. Add an alias to a wiki link and confirm that the original note still receives the backlink. The focused Linux package passed 163 repository tests across editing, links, search, preview and Markdown parsing. It excludes Apple UI and storage integration. The full package requires Apple frameworks.
- **E14 phone links.** The [React Native link routing test](../../mobile/src/components/workspace/mobileWysiwygLinkRouting.test.ts) includes a plain telephone number. Swift tests cover creation, retargeting, reopening and rejection of encoded dial commands. An extra disk round trip restored the original bytes after unlinking. No call was placed. On a disposable device, check the system prompt from an explicit tap in reading mode and Open in the editor, then cancel. Verify the behavior when calling is unavailable on iPad.

## Earlier local checks

| Check | Result |
| --- | --- |
| Swift document, storage and workspace package | 942 tests passed. Included draft recovery during concurrent edits, interrupted writes, folder operations, properties, preferences, links, history, Markdown, exports and coordinated Files logic. |
| Swift Git package | 85 tests passed using disposable repositories. Included branch history, merges, conflicts, exclusions, private files and stale upload approvals. |
| Existing React Native app on this branch | Lint and typecheck passed. All 2,784 tests passed with `VITEST_MAX_WORKERS=1`. |
| iOS app | Xcode 26.3 on macOS 15.6, iOS 26.2 SDK, arm64 simulator Debug and Release, unsigned arm64 device Release. The direct-target [build instructions](../README.md) exclude icons on this host. |
| UI tests | Before the link gesture change, ran 28 XCUITest cases using the [local test manifest](../README.md) against the same Debug app executable. On iOS 18.6, iPhone 16 Pro passed 24 cases and skipped four tablet cases. On iPadOS 18.6, iPad Air passed 26 and skipped two phone cases. Each iPhone 15 Pro run on 17.5 passed 23, skipped four tablet cases and failed one. All 74 applicable test and device combinations passed at least once across the runs. See the 17.5 failures below. |
| Localization | Verified 21 locale catalogs against 1,452 English keys and matched the app’s declared languages against all 21 catalogs. Eight language and region combinations ran on each device size. |

## Simulator runs

All exercises used isolated development containers and disposable vaults. Runs used iOS or iPadOS 18.6 unless otherwise specified. Screenshots, Markdown snapshots, transfer logs and recordings stay outside the source tree. No account credentials or existing customer vaults were used.

- **iPhone 16 Pro** — Switched vaults, created a local vault, opened Settings and the GitHub connection panel, composed a note with a task, checked it, edited a property and reopened the document. Checked title changes and inbound links, move and undo, cancellation, smart punctuation and redo. Compared saved bytes and restored content on disk. Followed internal links and previewed a PDF. Backgrounding during a plain-text edit preserved CRLF line endings. Checked the system Find and Replace panel. Deleted a text file from its own command palette and used Undo to restore identical bytes. In source mode, Return accepted the suggested wikilink and the exact path was present on disk.
- **Git working copy on iPhone** — Made a local commit and checked its ID. A pull gesture with pending edits in manual mode requested a commit. Renaming a previously ignored file required explicit review before committing it. Checked the working tree, index and branch head without contacting a remote.
- **iPad Air 11-inch** — Exercised portrait and landscape, sidebar changes, text reflow, touch and keyboard selection, reading mode, task checkboxes, Type configuration, list filters, visible fields, inspector opening and dismissal. Replaced an open file externally, continued editing and verified that Keep Both preserved the incoming and local contents independently.
- **6,000 notes** — Tested cached selection, scrolling beyond the first window, note history, property gestures, link aliases, link following, icon persistence and list preferences across a restart. A separate delayed-start run exercised selecting a cached note before live indexing completed.

## Files, local pictures, Properties and the sidebar

- Run `SidebarCountTests` with `TOLARIA_SIDEBAR_COUNTS=1` in the UI test runner and a disposable vault containing only `Current.md`, an unorganized Note. The test archives it from All Notes while a simulator-only delayed read fails. Compare Inbox, All Notes, Archive and Notes before the gesture, while pending and after dismissing the failure. The original file must remain intact. `TypeCollectionTests` also checks aliases, restore, deletion and a replaced note.

- On iPhone and iPad, cancelling the attachment picker left the note intact. Cancelling folder selection twice left the vault and editor available. Automated tests also exercised stale file requests and a conflict after copying an attachment. The local attachment remained recoverable.
- In the editor a local picture appeared over its reference. Focusing the line revealed its source. Switching modes, saving, reopening the document and opening the original image retained the exact Markdown and starter image. The reader and editor resolve the same file when root and relative names overlap.
- Both devices showed standard property suggestions on a note with no matching Type definition. Cancelling Status, saving URL and reopening produced just the expected URL on disk. Long-pressing a relationship opened the target’s Neighborhood. Back returned to the original source. On iPad the target opened beside the list. Tests cover hyphenated, legacy and nested property spellings.
- Opening creation from collapsed Views and Folders, cancelling and then saving tested both the immediate result and a relaunch. The saved view was in the vault’s views directory. The folder was at the root. On a long iPhone sidebar a new folder originally landed below the visible area. Both devices now check that the new view, root folder and subfolder can be tapped immediately. Both devices also opened Customize Types with the section collapsed. The iPad test taps the Views controls immediately after the slide. It caught an earlier version that reported offscreen positions for visible buttons.

## Markdown and split-view selection

- The iPhone and iPad simulators opened a note containing an HTTPS wiki image. Reading mode offered an explicit download for the example host. No request was made to that host in the test. Both devices accepted the Heading 2 command at the initial title. Direct file checks found exactly one heading marker and the expected template newlines.
- On iPad, rich Replace All changed the word in the paragraph, preserved the matching language label and kept the exact code body after closing and reopening. The package checks cover longer closers, joining delimiter runs, unusual line breaks, mixed line endings, adjacent tables, literal HTML examples and a one-million-character whiteboard. Source mode can still edit the literal Markdown.
- In the initial iPad runs, creating a note in Archive left the selected row outside the collection. Organizing the selected Inbox note also left the removed note open. After the changes, creating the note revealed Inbox and Back returned to Archive. An injected write failure kept the editor on the original note. Retry advanced to the next visible note after saving. Five test files matched their expected bytes. XCTest waited 60 seconds for an animation notification during the initial Back check and then continued successfully.
- A repeat in portrait exercised an Inbox with over 140 notes. Organizing a different row preserved the selected editor. With title sorting a newly created row could be outside the initial 48-row window and later land under the toolbar. The final rerun found the selected row visible and tappable after its title moved it near the end. Its 37 bytes matched the expected note.

## Inspector, editing and undo

- On iPhone and iPad, completing an unfinished quoted tag after an existing tag preserved both values through Save and relaunch. The raw Markdown contained two entries. Package tests cover quoted commas, punctuation, escaped characters, unfinished input and saved view filters.
- On both devices, rich Replace All changed the hyphen in a table cell without removing any divider hyphens. The reopened file retained the column count, alignment and frontmatter. Package cases include pipes, backslashes, line breaks, inline math and linked pictures.
- Switching a note with identical text between source and rich mode showed two URL matches, then none, then two again. Replace All was unavailable while the destinations were protected. The fixture inserts text before the default header and checks the full buffer. Simulated Command-A at the start of this test was inconsistent.
- With a custom Type, the existing relationship appeared above Priority on iPhone and below it on iPad. Selecting the suggested row opened a property form prefilled with Priority. Cancel retained the suggestion. In landscape on iPad a swipe on a property draft left the typed key in place. The overview dismissed on a separate drag after Cancel.
- On iPhone and iPad the note menu test adds a favorite, uses Edit to undo and redo it, relaunches and verifies both the menu and the saved favorite flag. The menu also checks that the original editor is still active at the time of the tap. A deep link during dismissal remains untested.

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
- A synthetic React Native catalog, home record, note and per-vault settings file were installed in disposable iPhone and iPad simulators on 18.6. Before restoration, the note appeared without its status or tag. After upgrading the development app, the status and tag appeared on both devices and survived a cold launch. The restored settings matched the original bytes. The note, catalog and source files stayed unchanged. This used synthetic inputs and two Swift builds. A signed client-to-client upgrade remains open.
- The preference tests cover a skipped startup after checkout recovery, inactive vaults, two previous homes, damaged records, unsafe files and both forms of the directory URL. The React Native tests cover serialized reads and writes, failed publication, recovery and skipping devices without Apple metadata support.
- Settings tests repeat failed writes and reject a stale Retry action after another failure replaces the original. A delayed history retry cannot submit a previous analytics choice. On iPhone 16 Pro with iOS 18.6 the packaged app hit a real file obstruction. Removing the obstruction, tapping Retry and relaunching confirmed the new channel choice. Both settings flows also passed in the Debug iPad app. On a reused iPad with 87 inbox entries, the test stopped scrolling before reaching its target. The test now locates the guide beyond the initial window. Inspector expansion and settings recovery both passed on repeat.
- With an offline Git fixture on iOS 18.6, a failed AutoGit disable kept Sync now unavailable. Retry saved manual mode and a cold launch restored it. A separate run started with two unreadable settings copies. Restoring those files allowed the Sync sheet to reload them without leaving the vault. The repeatable Debug test simulates a single bad read against valid files.
- Package tests check the transition to background during a settings write. They also cover retaining manual controls after a failed enable, avoiding a stale Git action after a failed disable and leaving linked Files independent of unrelated consent errors.
- Recovery tests import legacy labels and links, protect an empty catalog when a primary list is invalid, reject unreadable folders before migration, preserve valid Git selections and let stale selections fall away.
- `LegacyMigrationTests` covers non-string selection IDs alongside valid local and Git selections. `CatalogSelectionTests` requires a disposable container and `TOLARIA_CATALOG_SELECTION=1` in the UI test runner. Seed a catalog with `activeId` set to `false` and a valid `activeLocalId` for a vault containing `Current.md`. Give a second vault named Research a `Reference.md` note. Set the backup to a different vault containing `Forgotten.md`. Check that the first launch uses the current list and switching to Research persists across a cold launch. Compare the backup to the original primary and read the new primary with the React Native parser.
- On-disk Type tests replay an interrupted rename once, undo and redo the new name and links, restore a deleted definition and preserve the order of two inferred sections across relaunch. A batch that references a missing file leaves the previous Undo entry intact.
- Channel tests apply Stable to fresh and legacy settings, preserve a saved Alpha preference across relaunch, reject an invalid preference and leave the prior selection intact on a failed write. The UI flow checks the installed development identity after opting into Alpha and restores Stable.
- Files tests check incoming and outgoing changes, explicit conflict resolution, interrupted journals and an externally changed working copy. A provider returning invalid UTF-8 for a previously empty file forces a retry. A selected note can be read under the mutation lock during a Files merge. The read permission ends on success and failure and excludes unlinked checkouts.
- A failed catalog write after checkout left a copy outside the vault list. Repeating the operation now reuses a matching completed checkout. Tests cover a missing copy, an incomplete download, a different remote configuration and a later deliberate removal from the vault list. A recovered checkout does not advance the last successful sync.
- A previewed file replaced at the same path could be moved. Both move and delete compare the original preview with the file fingerprint. Tests verify that rejected actions leave the new content and inbound links alone.
- Atomic writes changed the file creation date, which moved notes in views sorted by Created. Tests now preserve a backdated local file across a draft write, a journaled revision and Undo. Restoring timestamps is best effort. A provider, interrupted recovery or a Git checkout can still supply a different creation date.

## Motion and responsiveness

The latest Files, editing, sidebar and tablet checks collected 895,893 display-link samples across 66 Debug processes on the two 18.6 simulators. Of 3,097 movement windows, 2,925 exceeded a 60 Hz frame interval and 160 had direction changes. These include startup, typing, keyboard resizing, automated swipes and retries. The checks record callback gaps under simulator load. They do not measure physical device frame presentation. Real-device timing remains open.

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

At the time of those focused editor checks the suite contained 30 cases. Two new cases exercise the first tap on an unfocused link and on a plain heading. After the caret fix, I ran the following focused checks. The full runs above used the previous editor.

| Simulator | Debug cases passed | Packaged Release cases passed |
| --- | ---: | ---: |
| iPhone 16 Pro · 18.6 | 6 | 2 |
| iPad Air · 18.6 | 7 | 2 |
| iPhone 15 Pro · 17.5 | 6 | 2 |

The Debug cases covered property form focus, ending bold text, creation and reopening after termination, first-tap typing in a link and a heading, and task list continuation. The iPad run also moved the divider through the available pane layouts with an active draft. In all three isolated containers, the restored link matched the original Markdown and the test character was inside the heading with the body unchanged. The phone on 18.6 ran before the final test assertion that checks the first nonempty line. The installed app executable stayed identical across the test rebuild.

Both first-tap cases then passed using the extracted Release app on all three devices with the final assertions. The installed executables matched the ZIP. These focused passes leave the earlier 17.5 crashes unresolved.

In the focused Debug runs the editor's longest callback gaps were 243.58 ms on iPhone 18.6, 185.50 ms on iPad and 348.72 ms on iPhone 17.5. The probe recorded reversals on row tracks and during height changes. These measurements include keyboard transitions and simulator overhead. They do not prove smooth device performance.

## Channel selection

The Swift settings tests verified the existing channel-selection event with an in-memory transport. Its additional fields are the selected channel and the outcome. They distinguish a failed write from a saved preference when distribution is unavailable. Restoring settings, a repeated save, opting in during the same change, and withdrawing consent do not generate that event. No real usage or crash data was sent.

## Image, formatting and iPad navigation checks

The UI suite at the time of this check contained 39 cases. The new cases cover three iPad Neighborhood routes, replacing text around image references and typing with two active traits. The full runs above used earlier builds.

- On iPadOS 18.6, opening Neighborhood from the editor revealed the list and kept the same body through Back and Forward. Selecting a favorite among two notes with identical titles reopened the original file. Back restored the second note. After abandoning a pristine source, its replacement appeared under All Notes. An outstanding read also yielded to Search. Selecting a favorite during a real provider transfer still needs verification.
- On the earlier iPhone build, Replace All changed two image paths and a caption. After the fix, the iPhone and iPad tests saved the prose change, reopened the document and retained all three references on disk. Tests cover a linked picture with additional prose, nested parentheses, quoted titles and incomplete syntax. Removing adjacent matches no longer leaves empty markers. Both a direct match and a replacement expanded to remove a wrapper must preserve composed character boundaries.
- The earlier iPad editor lost Bold after tapping Italic. The updated editor preserved both in the saved Markdown and after reopening. Swift tests also covered selecting a complete formatted run, literal asterisks around whitespace, Find across a run and extraction of visible text from PDF.
- The Debug iPad replacement test twice waited 60 seconds for an XCTest animation completion notification. The app process was still running. All four cases in that run passed. The iPad Neighborhood runs showed five horizontal editor movements with no reversals and a longest callback gap of 86.97 ms. In the duplicate-title run the four horizontal movements had no reversals and a longest gap of 40.40 ms. List, sidebar and inspector height changes reversed during that run. Timing on physical devices remains open.
- The packaged editor build passed both relaunch tests on iPhone 18.6, iPhone 17.5 and iPadOS 18.6. Checks covered the exact application executable installed, the editor contents and the saved file on both phones. The iPad test also passed the untouched-draft case. In a separate part of that run, XCTest again waited for animation notifications after the keyboard closed, this time in the favorite test. Screenshots taken during the waits showed the completed toolbar and pane changes. Their timing still needs a device check.
- In a further 34-case iOS 17.5 Debug run, 27 passed, six were skipped and the app exited during the folder form accessibility query. The three recorded process exits share a logging quarantine stack. The most recent stack resolves the callback to XCTest automation support. The folder test then passed three times alone and once beside both editor regressions. Settings and creation passed in the 34-case run. These outcomes do not establish the cause outside automation.

## Rich search and editor controls

The prior iPhone and iPad simulator package passed its 12 phone and 16 tablet cases on 18.6. Comparing the development preview files before and after the install found no differences in either starter vault or its vault catalog. This check covers an upgrade between two Swift development builds. A signed migration from React Native remains open.

A subsequent iPhone test saved a note containing the word Sun in prose, a link to Sun Map and an equation. Replacing Sun with Star redirected the link and rewrote the equation in the earlier package. After the fix, the iPhone and iPad tests each found two matches. Both reopened the changed text, and reading the files confirmed `[[Sun Map|Star Map]]` and the original equation. Focused tests also cover partial label changes, several matches in a single link, escaped table separators, unsafe delimiters and literal source editing.

The editor refreshes its note suggestions after a title save. Tests cover keeping the same files available while discarding old note titles during the refresh, rejecting a removed or differently encoded path, and clearing the menu for another editor session or inventory revision. On iPhone and iPad the UI tests selected the new title as a wikilink, inserted a starter image from the attachment menu and separately canceled a system import. Each saved Markdown document contained one original relative path. The image bytes matched the packaged starter file.

The Debug motion probe still samples geometry on each display callback. After startup it searches the full accessibility tree of a toolbar less often if it has no active controls that require this fallback. A repeated iPhone heading and live suggestion test showed 112 of 1,089 intervals above 16.77 ms before the change and 102 of 1,000 after it. Both traces captured editor, list, loading and row geometry. Their 95th percentiles were 41.38 ms and 47.89 ms. These measurements do not show a reliable performance improvement. The simulator tests do not establish device frame timing.

## Active collection commands

An iPhone test in the starter saved view previously returned two unrelated commands, for Inbox and All Notes. On iOS and iPadOS 18.6, the updated palette returns one matching command and Return opens the selected saved view, Project Type or Inbox settings. On the first phone run the Inbox test tried to use the list filter behind the sheet. After targeting the palette's own Search field, all three routes passed. The tests inspect settings without changing the saved view or Type. Swift tests cover the All Notes, folder, archive, missing item and Neighborhood cases, the active collection label and a Chinese query without word separators.

## Vault switcher and note rows

The text and the chevron in the vault menu both supplied the same accessibility label. On iOS and iPadOS 18.6 the earlier button read “Getting Started, Getting Started”. UI tests now check the full name once, verify that the control does not overlap Sync or the split-view toggle and open the menu at standard and Accessibility XL sizes. The iPad's narrower chevron lets the standard title fit in the portrait list. Enlarged or long names can still be abbreviated visually. The menu shows the complete name.

At Accessibility XL the narrow iPad list used to break “PM” across lines. Both devices now allow a multi-line title and give the timestamp and pending status their own line at accessibility sizes. Standard text keeps the original title and timestamp on one line. The selected text sizes and English screenshots cover a subset of Dynamic Type. They do not establish VoiceOver or Switch Control behavior.

The controlled-loading checks use Debug builds. With a 3.5-second delay, cancellation left the list in place and reopening succeeded. With a 9-second delay, the cancellation notice left the bottom toolbar clear and the sync control remained usable after cancellation. A local vault opens vault management from Sync. The packaged build ignores these delay settings, so its startup checks do not exercise cancellation.

## Keeping a selection on screen

The original long-press test checked the selection count and confirmed the editor stayed closed. Its screenshots showed that the list returned to the beginning and the selected row had disappeared from view. The new check failed on the previous simulator package. On an iPhone 16 Pro and an iPad Air running 18.6, the revised list kept the Editor guide visible when entering selection and after Done. The test scrolls beyond the initial 48-row window in a reused starter vault. If the guide is hidden beneath the navigation bar, the test now brings it back toward the center before pressing it.

The list keeps its selection binding during ordinary browsing and enables selection only for note rows in edit mode. The same row actions handle tapping, pressing and swiping. Check Shift–Arrow extension on a hardware keyboard and rapid selection changes during a live provider refresh separately.

## Pending sync work and update recovery

The core suite includes seven checks for sync history integrity. A stale primary for the same vault used to pass verification and overwrite the newer backup. The new checks compare pending revisions, exact paths, local-only exclusions and unpublished work after cold-start normalization. They also cover a different valid primary appearing while a recovery copy is being checked.

Seven update checks cover queued settings and sync writes, a failed channel choice, stale history, a changed vault or editor, invalidated consent, cancellation and an unavailable destination. With only a queue drain, five of the seven cases failed.

On iPhone and iPad simulators running 18.6, the [Debug rehearsal](SignedUpgrade.md#rehearse-the-save-step-locally) canceled once, interrupted the first save, accepted further typing, and reached the offline destination on retry. Both notes matched the complete revised editor text after relaunch. Separate file reads verified the empty starter document and the saved Markdown. XCTest first sent a literal comma when switching from software typing to a modified key. The test now moves the caret with an arrow key before invoking Command–Comma. Check a physical keyboard separately.

The phone and tablet traces recorded 3,181 and 34,583 frame samples. Of 122 moving windows, 119 exceeded the frame budget and six reversed direction. Of 3,554 distinct callback intervals, 192 exceeded 50 ms across app launches, keyboard presentation, automation and the retry. These simulator results leave physical motion quality open.

## Inspector, deletion and interrupted navigation

On iPhone 16 Pro and iPad Air running 18.6, separate inspector targets open a linked note or edit the relationship. Each is at least 44 points tall. The picker marks existing links as selected and disables them. Removing one of two links and relaunching left the other intact.

Cancelling a two-note deletion retained both notes. Confirming the same selection and choosing Undo restored the pair. Swift tests cover a different vault, missing notes and replacement at the same path, including visually equivalent text with different UTF-8 bytes. The external Files provider case still needs a device test.

With a table open, an incoming note link waited while typing continued. Saving opened the requested destination and the revised cell survived a restart. Cancelling an unfinished link edit kept the original text. A Debug-only failed write verified that Retry resumes the pending link, Back on iPhone cancels it, and choosing a different note on iPad supersedes it. After relaunch, both simulators reopened the original draft. Core tests cover a later successful autosave, another failed operation and a queued selection during a failed retry. They also cover sync scheduling during an open form and deferred refresh after a transfer.

## Quick Open and the command palette

The 18.6 iPhone and iPad Debug runs verified three keyboard scenarios. With two matches, one Down press followed by Return opened the second note. A changed query reset selection. Command–Period closed Quick Open without opening a note. The command palette stopped at the first and last results, then opened Archive. Quick Open announced the title and path once when the snippet repeated the title.

Before the cancellation fix, pressing Escape with the focused search field cleared the query but left Quick Open on screen. XCTest also sometimes left the text unchanged. The [hardware event check](../Tests/Keyboard/CheckEscape.swift) sent HID key 41 using AXe. On an iPhone 16 Pro and an 11-inch iPad Air running 18.6, one Escape returned from each filtered search to Inbox. The Inbox columns command still opened its settings sheet on iPhone. Some XCTest runs missed Command–K or Command–O after relaunch. Check physical keyboard shortcuts and accessibility settings on devices.

## Files imports and removal

On the iOS 18.6 phone and tablet simulators, the system Files picker opened a disposable folder with an unreadable note. The alert returned to the existing vault. The on-disk catalog, set of working copies and set of access records were unchanged. After repairing the note, the same folder opened successfully. Relaunch restored it. A manual sync after editing produced matching Markdown in the working copy and original folder.

On both devices, cancelling the removal sheet kept the linked vault. Confirming deletion of the app copy kept the original note byte for byte, removed the working copy and its access record, and left the starter available after relaunch. Separate Swift tests covered listing removal, folder collisions, changed documents, interrupted restores, committed removal with delayed cleanup, and a Files source inside another vault. Interrupted installation tests stopped at the move boundaries and reopened the same storage. They simulate the on-disk states that follow termination.

The six Debug runs recorded 62,828 frame samples across ten launches. Of 222 moving windows, 209 exceeded the frame budget and 40 reversed direction. Of 7,675 distinct callback intervals, 316 exceeded 50 ms. The runs include the system picker, keyboard and automation. They do not establish device performance. The tablet removal run recorded stationary list and sidebar frames. Real iCloud and third-party providers, permission loss and physical-device timing still need acceptance checks.

## Startup recovery

The opt-in [recovery tests](../UITests/VaultRecoveryTests.swift) use an isolated development container on each device. The five scenarios passed in Debug on iPhone 16 Pro and iPad Air 11-inch simulators running 18.6. A failed read leaves Retry on screen. When the saved list is readable, Manage vaults can switch away from a missing folder. The cached list remains browsable after an indexing failure. Its note buttons are disabled until fresh contents are available. An empty list opens vault management.

To reproduce, use a fresh simulator owned by this test. Set `TOLARIA_RECOVERY_FIXTURE=harbor` for the test runner and start one test at a time. Use `simctl get_app_container` to locate the development app’s data directory after each install. The example uses a local vault with ID `harbor`, label `Harbor`, directory `Local Vaults/harbor` and a UTF-8 note at `Documents/Local Vaults/harbor/Field.md` containing the line `Waiting for the tide.`. The two catalog files are `Documents/.tolaria-mobile-config/git-vaults.json` and its `.backup` sibling. The normal contents are

```json
{"vaults":[],"localVaults":[{"id":"harbor","directory":"Local Vaults/harbor","label":"Harbor"}],"activeLocalId":"harbor"}
```

- **Cold link.** Start with invalid bytes in both catalogs. Watch the test output for the attachment named `Ready for fixture repair`. In the three-second window that follows, compare both files with the original fixture and atomically replace them with the valid catalog, backup first. The requested note opens after the second Retry. Restart returns to the list.
- **Index failure.** First launch a working Harbor to warm its preview. Add `Unreadable.md` containing the three bytes `ff fe 80` in the same folder. On the repair signal, verify the catalog bytes match the healthy fixture and move only the malformed test file out of the vault. The selected ID and original note bytes must remain intact.
- **Manual choice.** Add a second local record with ID `missing`, label `Missing` and directory `Local Vaults/missing`. Leave the directory absent and select that ID in both catalogs. Run both link cases, restoring this fixture before each. Choosing Harbor honors a pending Harbor link and supersedes a link to Missing.
- **Empty list.** Set both arrays to empty and omit the selected ID. Verify that vault management opens without a retry prompt or a new starter vault.

These checks cover ordinary catalog and indexing failures. Recovery of a pending transaction or legacy installation can legitimately write files.

## Background conflict review

The review, dismissal and timeout scenarios passed in Debug on iPhone 16 Pro and iPad Air 11-inch simulators running 18.6. Both folders retained each version byte for byte. The opt-in [sync tests](../UITests/SyncNoticeTests.swift) use a linked folder selected in the system Files picker. Use a disposable development container. Set `TOLARIA_CONFLICT_FIXTURE=linked-additions` for the runner. After a successful sync, terminate the app and add two different Markdown files with the same unused relative path. Put one in the original folder and one in its managed copy. Keep the saved baseline unchanged. Use a fresh filename for each test. The interrupted review case starts with a previously detected, unresolved conflict.

- Wait for a live conflict. Verify that the list and compose action remain usable and no sheet opens until Review conflicts is tapped. The review should show both short previews in the initial viewport.
- Close the review, compose a new note and check that the keyboard stays up for eight seconds. Relaunch and reopen Sync. Sync now rebuilds the review from the current files. Keep both must preserve the two original byte sequences under distinct names and also sync the new draft.
- Repeat with Dismiss and with the ten-second timeout. In both cases the sync status must still open the review. The notice stays available while VoiceOver or an accessibility text size is enabled. That behavior still needs assistive-technology testing.

These checks use the local Files provider. The Git path shares the live notice but still needs a private remote and real authentication for end-to-end verification.

The 17 Debug runs on iOS 18.6 covered 27 launches. Across 104,670 geometry samples, 364 of 373 moving windows exceeded the frame budget and 25 reversed direction. A single delayed callback can affect many rows and axes in the same frame. Of 16,674 distinct callback intervals, 409 exceeded 50 ms. Median interval was 16.67 ms and the 95th percentile was 18.38 ms. The runs include UI automation, keyboard and sheet transitions. One iPhone run waited 60 seconds for an animation notification after a menu closed. These results call for further profiling on devices. They do not establish smooth animation at 60 Hz.

## Language preferences and list recovery

On iPhone and iPad simulators running 18.6, the empty vault picker followed Italian with US formatting, German after unsupported Hungarian, English with Italian formatting and the English fallback for Hungarian alone. Mexican and European Spanish used their respective labels. Traditional and Simplified Chinese used their respective scripts. The original bundle failed the Italian check. These launches verify preference selection in the picker. Further review of translated editing and sync screens remains open.

The Debug tests used a disposable local vault. Two notes used different line endings. Another note stayed outside the selection.

- Fail the first write, then tap Retry. Both Organize and confirmed deletion kept the selected pair for recovery. One Undo restored both original files. The app showed both notes after relaunch. Single-note Organize also passed.
- Fail the refresh after the batch reached disk. Retry refreshed the committed result. Undo restored both files byte for byte.
- Move a note with an outbound relative link and another note linking to it. Retry completed the move and Undo restored both files and paths. A package test interrupted the move before rewriting links and verified recovery and one Undo. Another rejected a destination already reserved by a file with the other Markdown extension.
- Replace a note externally while the alert is open. Retry rejected the changed note, closed the obsolete folder chooser and kept the replacement at its original path.
- Fail the refresh after an inline rename. Done brought the editor back with the new name. The new path persisted across launch and the referring link pointed to the renamed note.

These checks cover the tested note actions only. Independent writes, folder operations, attachment moves and adverse behavior on external providers need separate verification.

The ten Debug runs on 18.6 included 42 launches, 88,582 geometry samples and 11,535 display callback intervals. Of 83 moving windows, 74 exceeded the frame budget and seven reversed direction. Some windows share a callback. The 95th percentile callback interval was 28.37 ms, with 373 intervals above 50 ms. The runs include concurrent local analysis and automation. Smoothness remains unverified.

## Keyboard navigation and editor continuity

[PaneShortcutTests](../UITests/PaneShortcutTests.swift) and [EditorPaneTests](../UITests/EditorPaneTests.swift) cover the compact workspace and regular-width iPad. These are XCUITest keyboard events on the 18.6 simulators. A physical keyboard, marked text and rapid reversals during a live provider transfer still need device checks.

- On iPhone, ⌘2 showed the list and ⌘3 showed the sidebar. ⌘1 returned to the edited note. A leading-edge swipe then closed the note and relaunch showed the saved title. ⌘F searched the vault while the editor was hidden. Editor Only also worked from the palette.
- A new untouched note stayed open through a sidebar visit. Switching to the list discarded it. Go Back reopened the previous note and Go Forward returned to the list. A delayed open survived ⌘1. System Back still canceled a delayed read.
- A forced first save failure left the draft open under the original filename. Switching again saved the heading under its generated filename. Only that file should appear after relaunch.
- For a return during automatic naming, launch the Debug app with `TOLARIA_DELAY_AUTO_NAME=1`. Type a unique first heading and a second line, select the last character and press ⌘3. While the sidebar creation control is disabled, press ⌘1. Check the generated filename, type over the selection and undo the replacement.
- Typing resumed at the caret and replaced only the selected letter. Undo after a list visit and Redo after a sidebar visit worked. Find retained the query and the second match. Replace retained the active field. The editor reuses the detached text input only for the same session, mode and bytes.
- The scroll fixture was a Markdown note titled Pane viewport with 150 task lines. Edit mode returned the same checkbox within three points without opening the keyboard. In Read mode, the same checkbox was initially displaced by more than 500 points. The restored position on iOS 18.6 passed a one-row tolerance of 47 points. The iOS 17 fallback uses the source line and still needs verification, particularly on rows taller than the screen.
- On iPad, the shortcuts and divider drag changed the number of columns while keeping the same editor and note text.

The frame probe captured 108,976 samples in 26 Debug processes, including failed attempts. It flagged 1,365 of 1,392 moving windows and 33 reversals. Shared display callbacks can affect multiple views at once. Of 19,658 distinct callback intervals, 746 exceeded 50 ms. The median was 16.67 ms and the 95th percentile was 35.33 ms. The probe and the simulator share resources with the build and test tools. These measurements leave animation quality on hardware open.

## Rename to Title

- [TitleRenameTests](../UITests/TitleRenameTests.swift) uses an isolated Inbox with a file named `Harrier 203.md`, the heading `Salt Marsh 203` and the test environment variable `TOLARIA_TITLE_FIXTURE=203`. The Debug app delays the read by 7.4 seconds. Open the note and swipe its row before the read completes. The original build kept the old filename. On both 18.6 simulators the editor now showed `salt-marsh-203.md`. Undo restored the old filename and the note still had its original bytes after relaunch.
- [PaletteRenameTests](../UITests/PaletteRenameTests.swift) creates a uniquely titled note and runs the command with ⌘K and Return. After relaunch the title must appear at its new path and the previous path must be absent.
- [DraftBufferTests](../Tests/TolariaCoreTests/DraftBufferTests.swift) exercises a preview whose heading looks identical to the list row but has different UTF-8 bytes. The editor accepts a request for its saved or displayed revision. The prior saved revision expires after the next save. A live provider transfer still needs separate verification.
- The Debug frame probe collected 40,840 samples over nine processes including the initial failing run. It flagged 85 of 91 moving windows and three direction reversals. Among 3,686 distinct display callback intervals, 142 exceeded 50 ms. The median was 16.67 ms and the 95th percentile was 29.05 ms. These simulator results warrant profiling on hardware.

## Immediate list feedback and interrupted writes

[PendingRowTests](../UITests/PendingRowTests.swift) uses an isolated Inbox with two fresh Markdown files named `QA Bulk <tag> A.md` and `QA Bulk <tag> B.md` and a local note named `Field.md` in the Harbor test vault. Set `TOLARIA_BULK_FIXTURE` to the tag in the test runner. The Debug simulator holds the read for B until cancellation with a 40-second safety limit. Other reads retain their normal timeout. The test issues the gestures while that read still owns the workspace.

- Organizing A removes it from the visible list while B is loading. Canceling the read lets the write run. A simulated first write failure restores A. Retry removes it and Undo restores both notes through relaunch.
- Add and then remove a favorite during the read. The second swipe offers Remove before the first change reaches disk. Undo twice to check that both operations happened in order. Repeat with an interrupted first write and a failed refresh after the first write. The later tap survives both Retry and dismissal of the failed refresh.
- Open a link to Field while Retry is visible. The link waits for both favorite changes before the editor opens. This check uses the running app through the system URL handler. Launching a new process would discard the transient queue.
- [BulkRetryTests](../UITests/BulkRetryTests.swift) uses the same visible pair and a third visible note. Two selected rows return after a pre-write failure. Retry and Undo restore the pair. A refresh failure after publication recovers the original action without another write.

The display uses [ListProjection](../Sources/TolariaCore/ListProjection.swift). It keeps the original note data intact and checks each pending action against its vault and source bytes. [FlagEditTests](../Tests/TolariaCoreTests/FlagEditTests.swift) verifies that a later tap follows only the matching committed revision. The next section describes how individual archive and organization changes can proceed during a slow read.

The 18.6 simulators ran all six pending-row cases on each device. On iPad a failed organize retained the active editor until Retry selected the next visible note. On iPhone the normal timeout still offered Retry and Cancel. The two test files on each simulator retained the original Markdown bytes after the final run.

The Debug frame probe captured 603,742 samples in 72 processes, including failed attempts. It flagged 796 of 941 moving windows and 30 reversals. Among 39,767 distinct display callback intervals, 1,786 exceeded 50 ms. Median was 16.67 ms and the 95th percentile was 41.2 ms. The probe covered list, loading, row, selection, bulk, editor, inspector and sidebar views. The scenarios did not exercise a floating button. Repeat on physical hardware with lighter instrumentation before accepting the animation timing.

## Independent reads for Organize and Archive

[PreparedFlagTests](../Tests/TolariaCoreTests/PreparedFlagTests.swift) reproduces a failure where invalid UTF-8 in a different note prevented organizing the selected one. Individual Organize and Archive writes now check the selected Markdown file, including its original bytes, before publishing. The same journal entry supports targeted readback on Undo and Redo. Retry after a completed write reads the current file and validates the receipt before it can acknowledge success. A changed note stays intact. The iPad editor also verifies the next visible note before selecting it automatically.

[FlagReadsTests](../Tests/TolariaCoreTests/FlagReadsTests.swift) holds a read for A open while B reaches disk. Undo follows the order of the committed changes. Tests also cover case aliases, timeout and clearing a queue. [IndependentRowTests](../UITests/IndependentRowTests.swift) uses the same disposable Inbox pair as PendingRowTests. Delay the first read and fail it after ten seconds. Organize A, then B. Check B's acknowledgment before A fails, the return of A alone, the absence of B after relaunch and the restoration of both after Undo.

## Independent bulk changes

[FlagBatchTests](../Tests/TolariaCoreTests/FlagBatchTests.swift) checks an overlapping chain of requests, including a queued command that spans a busy path and a free one. A disjoint note can save first. A later edit to an overlapping note can follow an earlier save only through the exact original bytes, submitted revision and current saved bytes. The tests also exercise a 13-note interruption, one Undo, an unrelated invalid UTF-8 file, case aliases and replacement of a selected note that needed no change. A mixed selection with unreadable bytes in the last note left all files unchanged. After the fixture was repaired, Retry changed only the two remaining notes and one Undo restored the originals.

[IndependentBatchTests](../UITests/IndependentBatchTests.swift) ran on iPhone 16 Pro and 11-inch iPad Air M3 simulators on 18.6. On the previous app a delayed swipe blocked long-press selection. After the change, a separate pair reached disk before the original swipe failed. Only the failed note returned to Inbox. The organized pair survived relaunch. All three raw files matched their original hashes after one Undo and another relaunch.

Another failure left a saved pair selected in Inbox after an interrupted refresh. It also left deleted notes visible even though their files were gone. Both tests now check that Done acknowledges the existing write, exits selection and leaves the pair available for one Undo across restart. Earlier single-note checks on these simulators logged a 60-second wait for a menu animation notification on each device. The tests passed but the wait needs investigation on hardware.

[BatchArchiveTests](../UITests/BatchArchiveTests.swift) archived two of three notes, relaunched into Inbox, unarchived the pair from Archive and relaunched again. Two separate Undos restored the archived state and then the original Inbox. Debug on both simulators produced the expected flag values and byte-for-byte originals. The final Debug runs recorded 198,565 samples in 22 processes. Across 479 measured movements, 427 exceeded the frame interval budget and 45 reversed beyond the tolerance. Device timing remains unverified.

The history journal still serializes final publication. A slow commit, a configuration change or an operation that needs the full catalog can delay other work under R05 and V12.

The iPhone and iPad simulators on 18.6 both passed the two-note failure, relaunch and Undo sequence. The iPad also kept a different open editor selected and advanced after a successful Retry. The mobile change from the map's reference through `36f7711c9` added Android storage access framework import. It introduced no additional iOS requirement.

## Bold and italic inside a phrase

In the rich editor, start with `**red green blue**` and select just “green”. Tapping Bold used to save `**red **green** blue**`. The two stray spaces inside those delimiters made the result ambiguous. [CombinedToolbarTests](../UITests/CombinedToolbarTests.swift) now checks the exact Markdown, keyboard Undo and Redo, explicit save, termination and reopening.

| Action on “green” | Markdown after reopening | Visible result |
| --- | --- | --- |
| Bold | `**red** green **blue**` | Only red and blue stay bold. |
| Italic | `**red *green* blue**` | All three words stay bold. Only green gains italics. |

[Selection tests](../Tests/TolariaCoreTests/EmphasisSelectionTests.swift) cover selections that start and end in different runs, active toolbar state, Unicode, reading, export and Find. [Boundary tests](../Tests/TolariaCoreTests/EmphasisBoundaryTests.swift) cover punctuation, removal at style boundaries, images, tables and equations. The editor parses a proposed change before applying it. If escaped or literal punctuation would alter the text or produce unintended styles, both source and selection stay unchanged. These checks cover one nested level of bold and italic. Other combinations of inline styles still need testing.

The iPhone and iPad 18.6 simulators each passed the three Debug scenarios, including composing both styles before typing. For each device the before and after files from both selection tests differed only by the expected Markdown change.

The Debug motion probe captured 131,781 samples across 27 processes including the original failed run. It flagged 549 of 579 moving windows and 13 reversals. Among 15,218 unique callback intervals, 869 exceeded 50 ms. Median was 16.67 ms and the 95th percentile was 60.02 ms. The latest phone and tablet runs had 95th percentiles of 33.91 and 88.04 ms respectively. The probe covered editor, list, row, loading, sidebar and inspector views. No floating action button or controlled loading transition was part of these formatting actions. Hardware profiling remains open.

## Strike, highlight and mixed styles

[CombinedToolbarTests](../UITests/CombinedToolbarTests.swift) selects “green” inside three previously formatted phrases. The original implementation put markers on the wrong side of both spaces. Undo and Redo must restore the exact buffer. Saving and reopening must keep the new style.

| Starting Markdown | Toolbar action | Saved Markdown |
| --- | --- | --- |
| `~~red green blue~~` | Strikethrough | `~~red~~ green ~~blue~~` |
| `==red green blue==` | Highlight | `==red== green ==blue==` |
| `**red green blue**` | Highlight | `**red ==green== blue**` |

[Selection tests](../Tests/TolariaCoreTests/DecorationSelectionTests.swift) also exercise whole runs, word fragments, multiple paragraphs, combined characters and protected links and code. [PDF tests](../Tests/TolariaCoreTests/DecorationExportTests.swift) render the exported page and sample a blank region between words. They check for yellow behind the text and a thin stroke across it, while retaining the text in the PDF.

[RichReplaceTests](../UITests/RichReplaceTests.swift) checks two saved notes after Replace All and relaunch. Replacing “red green” with “cyan” in `red ==**green blue**==` leaves `cyan ==**blue**==`. Removing “red” in `~~red ~~` leaves the original space and the following paragraph. Empty strike markers previously risked turning the rest of the note into a fenced code block. [Replacement tests](../Tests/TolariaCoreTests/DecorationReplacementTests.swift) cover nested boundaries and regex deletion of all words, retaining the exact intervening whitespace.

The 18.6 phone and tablet simulators each passed six Debug toolbar cases and two rich replacement cases. Both sets of saved Markdown attachments matched the expected edits byte for byte. The toolbar cases cover applying and removing individual styles, including Undo and Redo for the five selection cases. They do not establish parity for arbitrary combinations of four marks, foreign renderers or malformed Markdown.

The TOL-339 Debug probe recorded 199,272 view samples across 34 processes including the two original failures. It flagged 775 of 816 moving windows and 25 direction reversals. Across 20,794 unique callback intervals, 1,133 exceeded 50 ms. Median was 16.67 ms and the 95th percentile was 56.50 ms. The probe covered editor, list, loading and rows on iPhone, plus sidebar and inspector on iPad. These actions have no floating action button transition. Controlled loading was outside the tested scenarios. The measurements warrant profiling on physical devices.

## iPad keyboard and library controls

[TabletKeyboardTests](../UITests/TabletKeyboardTests.swift) covers the list and sidebar beside a focused editor on the 18.6 iPad simulator. Originally, the bottom of Search and New Note fell 361 points below the top of the formatting bar in portrait and 446 points below it in landscape. The buttons now end 6.5 points above the bar in both orientations. Rotating from 820 × 1180 to 1180 × 820 and back preserved the insertion point. Arrow input followed by insertion produced the expected word. Dismissing the software keyboard kept the selected row within three points of its original position.

Creating a second note preserved the first through relaunch. Both closing Quick Open by touch and pressing Command-Period in simulated keyboard mode returned to the draft. In one earlier [pane run](../UITests/TabletPaneFlowTests.swift), the first screenshot after dragging showed an empty note. The repeat passed. Checks now capture the title before and after keyboard dismissal and after each of three divider moves. The cause of the earlier blank note remains unconfirmed.

The TOL-339 Debug probe recorded 275,204 samples from 28 iPad traces across seven runs, including the original failures and an intermediate layout. It flagged 1,270 of 1,436 moving windows as over budget and 43 reversals, 24 in windows with visible samples. Of 16,655 unique callback intervals, 1,171 exceeded 50 ms. Median was 16.67 ms and the 95th percentile was 83.64 ms. The two isolated software keyboard dismissal cases showed no visible reversals. List height changed direction during simulated arrow input, Search or rotation. The final three pane tests showed no reversals, with 210 of 264 moving windows over budget. These measurements cover the editor, list, rows, sidebar, inspector and loading views. This flow has no floating action button. Measure responsiveness on hardware before accepting animation quality.

## Keeping a long note in view on iPad

[TabletReadingTests](../UITests/TabletReadingTests.swift) uses a disposable vault containing `Coastal survey.md`. Start the file with `# Coastal survey` and a blank line. Repeat the two paragraphs below 100 times with a blank line after each paragraph, numbering the stations from 1 through 100. Use LF and a final blank line. The repeated text gives each section the same height at any particular width.

```markdown
- [ ] Station 1

Compare the position of the headland with the previous chart before marking the shoreline. At low tide follow the path along the dunes to the old stone pier.
```

The test tracks the first fully visible task and its neighbor after two or four vertical swipes. Widening the viewport may shorten the preceding paragraph. Bound that change by the measured decrease in the distance between the two tasks. At the original width, the position and spacing must both return within three points. Checking position alone missed an overlap after rotating back to portrait. One pair of checkboxes was 34 points apart instead of 172, with the first label out of view.

On iPadOS 18.6, hiding the list used to move the tracked task by 641 points in the editor. Rotation shifted it by 141 points. In Read mode, hiding the list moved the same passage offscreen. With the new layout, all 16 measurements in the Release simulator build stayed within 0.25 points of the original vertical position across divider drags, list toggles, rotations in both directions and scrolling to a new passage. The file stayed byte-for-byte identical. The active draft test also passed through rotation with the keyboard open.

On iPhone 18.6, the same Release package passed four checks for the caret and selection, Undo and Redo, the editing viewport and Read mode after switching panes. The 150-task Markdown file stayed unchanged.

With frame recording enabled, Command–3 intermittently failed to open the sidebar in [EditorPaneTests](../UITests/EditorPaneTests.swift). It failed twice on the previous build as well. Switching XCTest to hardware input before opening Read mode passed three isolated runs and one grouped run. These simulator results leave physical keyboard behavior open.

The TOL-339 Debug probe recorded 166,138 samples across the final two iPad groups and the four iPhone cases. It flagged timing gaps in 975 of 989 moving windows and 17 direction reversals. These windows can span multiple actions and include offscreen views. They do not measure the percentage of frames dropped. The editor had no detected reversals. List, row and sidebar motion still needs profiling on hardware. The test did not simulate controlled slow loading. No floating action button participates in these flows.

## File previews and literal editing

[FilePreviewTests](../UITests/FilePreviewTests.swift) opens files through Quick Open. Use a disposable vault on each simulator. The tests skip absent fixtures. A complete run must execute the ten standalone cases and the external edit case with no skips. The text tests change their fixtures, then reopen them after terminating the app.

| Fixture | Contents |
| --- | --- |
| `Buoys.png` | A 480 × 240 teal image with a white circle on the left and a solid orange (#F09A37) rectangle from x = 292 to 432, y = 48 to 192. Avoid any other orange features. |
| `Channel.pdf` | Two 720 × 1100 portrait pages. Use a solid blue background on page one and orange on page two. Put any titles near the top. |
| `Incomplete.pdf` | The UTF-8 string `page unavailable` with a final newline. |
| `Sonar.txt` | Six bytes from 0x00 to 0x05 in ascending order. |
| `Offshore.mdx` | `# At sea`, a blank line and `<Sounding depth={8} />` with a final newline. The test types into the document, discards and reopens it after relaunch. |
| `Soundings.md` | The first sample below, with LF line endings and a final newline. |
| `Lowwater.md` | The same sample with `_format` in place of `_display` and `Lowwater` as its title. |
| `Logbook.txt` | The second sample with LF line endings and a final newline. The test alternates between this content and the same bytes with `# Chart \| *depth*` appended without a trailing newline. |
| `Gauge.txt` | Exactly `Tide at noon`, with no newline. Use the external writer below for this case. |
| `Survey.txt` | Start with the UTF-8 byte-order mark. Write three lines containing `---`, `# Tide log` and `**North**`. End every line with CRLF. |

```markdown
---
_display: sheet
title: Soundings
---
Place,Depth
Bay,12
Pier,8
Total,=SUM(B2:B3)
```

```text
---
type: Sample
---
**Tide** ==1== [[pier]]
```

For `testBackgroundSavePreservesLiteralEditorAndCaret`, record every version of Survey.txt on the simulator while the test runs. After pressing Home and returning twice, the last line should progress from `Depth m` to `Depth 12m`. The insertion point should stay before the m without a tap. Save and reopen after relaunch. Check that the last line is `Depth 12.5m` without a final newline. The next run alternates to `Depth 12.8m`. Verify that the byte-order mark and the three CRLF pairs survive every write. Use [AssetReferenceTests](../Tests/TolariaCoreTests/AssetReferenceTests.swift) to check a second request during an outstanding write, Undo back to the original and a rejected follow-up write.

For `testDiscardAfterConcurrentChangeReloadsPreviewAndNextEdit`, set `TOLARIA_FILE_CONFLICT=1` in the UI test runner. Watch the live Xcode test log for the first wait for the `file.editor` text view in this case. From the host, resolve the disposable app's data container again with `xcrun simctl get_app_container`. Check the original contents and atomically replace `Gauge.txt` once with `Tide at sunset` without a newline. Do this before Save. The editor must retain the local draft after the failed save and an app switch. After Discard, both the preview and a second edit in the same sheet must show the replacement. Compare the file on disk with the replacement after the test.

In the earlier Release simulator package on iOS and iPadOS 18.6 the original eight cases passed on each device. Rotation used to reduce a zoomed image from 2.5× to 1× on iPhone. The test double taps at 35% of the width, checks both magnification and center after rotation, then returns to fit and checks both orientations. The iPad sheet retained its size in this test.

The PDF check reads the pixel at the exact center of the preview and verifies a transition from blue to orange on a swipe. Resampling the whole preview to one pixel could select the gray border. A malformed PDF and a binary file named as text both offered Open In without an Edit action. The sheet notes preserved source text after two round trips each. The MDX file stayed unchanged after discard.

On iPad the first simulated Command–A missed the selection. The test detected the appended text before Save and the file remained unchanged. After switching XCTest to hardware input before Select All, both devices saved and reopened the replacement. Independently comparing the on-disk files confirmed both versions of the text fixture and unchanged bytes for the other seven files. External apps, physical keyboards and provider revocation remain unverified.

The TOL-339 Debug probe recorded 166,972 samples from 23 launches in ten groups, including the initial failures. It flagged timing gaps in 1,511 of 1,620 moving windows and 79 direction reversals. These cover the list, rows and sidebar behind the preview. The probe does not track the image pixels themselves. The rotation test checks position and zoom at rest. Smoothness under continuous pinch and pan still needs physical device checks.

### Double-tap zoom and Reduce Motion

Run `FilePreviewTests/testDoubleTapZoomsAtTheTappedPointAndReturnsToFit` in portrait twice on each device. In Settings → Accessibility → Motion, enable Reduce Motion for the first run and disable it for the second. Record each run separately with `xcrun simctl io "$TOLARIA_QA_DEVICE" recordVideo --codec=h264 reduced.mp4` or `standard.mp4`. Check the motion log's `reducedMotion` flag. XCTest checks the final 2.5× magnification, the focal point and the return to fit. Its screenshots alone cannot detect an unwanted animation.

Run the [video check](../Tests/Media/CheckPictureZoom.swift) from the repository root on macOS.

```sh
xcrun swiftc -O apps/ios/Tests/Media/CheckPictureZoom.swift -o /tmp/CheckPictureZoom
/tmp/CheckPictureZoom reduced reduced.mp4
/tmp/CheckPictureZoom standard standard.mp4
```

The check counts frames between the fitted and zoomed widths of the orange marker. Use the specified fixture and keep the viewport fixed. Both transitions should have zero intermediate frames with Reduce Motion enabled and at least three with it disabled. The recording can omit static frames. These counts do not measure input latency or frame pacing.

## Inbox, editor and Properties

Using a disposable vault, the same seven Inbox notes and the Launch meeting document were exercised in the iPhone and iPad simulators. `LibraryPresentationTests` checks the position and hit areas of Search and compose, collection filtering and clearing, rename access without a filename in the navigation bar, opening Properties, and ending editing. The iPad Air 11-inch initially truncated a photo note’s title. Moving the thumbnail beside the summary on iPad left room for the full title.

`InspectorOverviewTests` checks the order and visibility of Type, Status and Folder, sheet resizing on iPhone, the iPad toolbar, cancellation and draft retention. `InspectorFolderTests` uses the disposable Filing check note and Filed directory. Both devices moved the open note, reopened the new location after restart, and matched the original file byte for byte. Cancelling the folder picker left the 17 sample files unchanged.

On iPhone, the form focus, URL shortcut, quoted tag completion, linked neighborhood and reader position checks passed. The local picture and tag completion checks first ran without the Getting Started picture and spreadsheet. They passed after the fixture vault received the corresponding resources from the starter manifest. The remote picture test required explicit download and retained the source.

`AccessoryLayoutTests` checks that all six primary keyboard actions fit together with at least 44-point targets. Both devices checked checklist text after hiding the keyboard. An iPad regression also caught the Insert menu showing a selected state alongside Checklist. Restricting that highlight to bulleted and numbered lists passed the repeat. Existing attachment insertion and typing plain text after bold also passed. The iPad Type suggestion order test passed after a 60-second wait for an animation notification while the More menu was open. Frame measurements still contain intervals above the 60 Hz target. These checks do not establish device performance or full prototype fidelity.

## iPad Properties through rotation

The original overlay covered the note in portrait and failed the editor hit test. On an iPad Air 11-inch running iPadOS 18.6, the new trailing pane kept Launch meeting visible and interactive in portrait, landscape and portrait again. The test checked the note's visible width and right edge against the Properties navigation bar, checked the list search control at each width, then closed Properties and compared the full text with the original. The folder picker still opened and cancelled without changing the note.

## Backlinks and links in the note

Properties shows explicit relationships. The design review removed the separate Backlinks, Links in this note and empty reference sections on both devices. [InspectorBacklinkTests](../UITests/InspectorBacklinkTests.swift) checks for those omissions, follows an explicit relationship and checks its row spacing. Neighborhood retains backlinks and the note still supports following body links.

## Note gestures and selection

The previous iPhone swipe exposed Delete ahead of Favorite. A long press in a scrolled Inbox could also leave the selected note above the viewport. The new row actions use the measured width from touch down. A long press keeps the initiating row in view when the list adds checkboxes.

[NoteSwipeTests](../Tests/TolariaCoreTests/NoteSwipeTests.swift) covers the exact 68% boundary in both layout directions, retreat and cancellation, and adjacent confirmations in different day sections. [NoteSwipeFlowTests](../UITests/NoteSwipeFlowTests.swift) checks a fast 66% release, a fast 70% Archive, explicit restore, a slow 70% Organize, Undo, relaunch and cancellation of the deletion dialog. The list also retains the leading swipe for Rename to Title.

On the iPhone 16 Pro and 11-inch iPad Air M3 simulators running 18.6, the long-press test kept the selected note visible through Done. Each recording of the slow Organize gesture showed 17 frames with green at both sides and a white check in the center. The Debug probes reached the full 402-point phone row and 340-point tablet row. The same note returned once after Undo and relaunch. The simulator still recorded frame intervals over budget. Physical haptics, interrupted gestures on a device and assistive input remain unverified.

## Selection bar and selected note icons

[SelectionBarTests](../UITests/SelectionBarTests.swift) runs in an Inbox with at least one note. It holds a row, checks the three action buttons, closes with Done and checks that the original note remains available. It also opens Edit with no selection and checks that the actions are disabled.

Before the change, Organize settled 13 points below the compose button on the iPhone 16 Pro simulator and 10 points below it on the 11-inch iPad Air M3. The note list first shrank and then grew on entry. Leaving selection reversed the movement. All 20 captured switches in the earlier bulk tests spanned about 70 points of list height.

The new buttons share the same inset and center line as Compose. On both 18.6 simulators the action targets measured at least 44 points high. The selected iPad row now lets the system choose the foreground for its Type icon against the highlight. In the previous capture, the blue icon matched the blue background exactly. The icon was visible in the new light and dark captures.

The Debug motion probe sampled the same list throughout 12 switches between Compose and the selection count across both simulators and both appearances. List height stayed constant in every sampled transition. The probe still recorded gaps between display callbacks above the frame budget. This verifies layout stability in the sampled frames. Smoothness on physical devices and iOS 26 glass rendering are still open.

## Collapsing sections in a note

[MarkdownSectionTests](../Tests/TolariaCoreTests/MarkdownSectionTests.swift) covers nested headings, fenced examples, empty sections, repeated titles, emoji, CRLF and task offsets. [SectionDisclosureTests](../UITests/SectionDisclosureTests.swift) uses a disposable Launch meeting note with two sections. The earlier editor had no control. During development, reopening a section sometimes left a task button over a heading. The test checks the restored positions within two points and compares the underlying text.

The tests cover collapsing and reopening, tapping the next heading to edit, toolbar Undo and Done, keyboard Undo and Redo, source mode, Find and the separate reading view. The keyboard cases include hardware typing and mixed input with the simulated hardware keyboard already active. When Command-Z was the very first external input after touch typing on 18.6, the text view received no key press and the edit remained. The tests establish the external keyboard with a left arrow before touch entry. Check the first shortcut after attaching a physical keyboard separately.

The comparison uses the prototype's Personal vault. The iPhone and iPad simulators showed the section controls in the resting editor and removed them while typing. The 17 sample files matched their original hashes. At that checkpoint, the 18.6 bars, metadata spacing and green checked task differed from the prototype. The recordings cover opening and closing a section. The motion probe covers the surrounding workspace and does not measure individual TextKit paragraphs or caret rotation. Verify frame timing, VoiceOver and Reduce Motion on hardware.

## Title spacing, checklist buttons and reading view

[TaskAppearanceTests](../UITests/TaskAppearanceTests.swift) uses a separate Launch meeting checklist in a disposable vault. On the iPhone 16 Pro and 11-inch iPad Air M3 running 18.6, the initial styled view used green for the completed task. The first task sat about 130 points below the metadata in this short note. Both assertions failed. An image layout inset and the paragraph spacing around the leading Markdown separator contributed to the gap.

The first version of the reader also shifted the note left by its horizontal inset. The first button extended 10 points beyond the column. The underlying text input still appeared in the accessibility tree. The reader now includes margins within the scroll targets and the app keeps the same input offscreen while reading. Switching back preserves Undo and Redo for a typed character. Both modes show a blue Phosphor check. The tests verify 44-point targets, independent selection of adjacent tasks, one accessible button for Confirm the room and the absence of the covered editor.

In the Personal sample the distance between the centers of the metadata and the title fell from 76.3 to 45.7 points on iPhone and from 76 to 45.5 points on iPad. In the shorter checklist the reader and editor positioned the check and label within half a point of each other. The completed label was missing its strikethrough in the intermediate reader. The updated reader shows a continuous stroke of 129 points on iPhone and 113 on iPad, within half a point of the styled editor.

In the save test, completing Invite the design team leaves the keyboard closed. Save and relaunch show the second task checked and the third task open. Clearing the second task in reading view, saving and relaunching restores the original note. Comparing the saved files on both simulators showed that just byte 88 changed from a space to `x`. The restored file matched all 180 original bytes. These simulator checks cover the accessibility hierarchy. Test spoken navigation, Reduce Motion and physical keyboard switching on hardware.

In the iPhone regression group, the keyboard shortcut for showing the sidebar missed once in reading view. The same test passed separately in Debug and Release. On iPad, rotation, divider dragging and reading-view resizing passed. When reopening the list beside the editor, the width assertion sampled the moving pane at 486 points. The frame probe showed it settling to 480 points 117 ms later. The previous Release build also failed at 487 points. The test now waits for the exact original width before verifying the paragraph.

## Moving a linked note from Properties

[InspectorFolderTests](../UITests/InspectorFolderTests.swift) and [InspectorOverviewTests](../UITests/InspectorOverviewTests.swift) use a six-file disposable vault named Personal on iPhone 16 Pro and 11-inch iPad Air M3 simulators running 18.6. A second sheet used to cover Properties. Tapping Folder now reveals the choices in place. Tap it again to close them. Compact choices use Phosphor marks and 44-point targets. At accessibility text sizes or above 24 folders, the form uses individual rows so it can load them as needed. The File menu keeps its own destination sheet. In a separate vault with 43 folders, the original list put Writing 10 directly after Writing 1. The updated picker uses natural numeric order. After the move and restart the 46 files matched the expected contents.

The linked fixture has six files. Filing check.md refers to Guide book.md with a relative wikilink and a Markdown link. It also embeds lake.png. The guide links back, uses CRLF line endings and contains a code sample. Taken/FILING CHECK.markdown makes Taken unavailable. Filed notes is a sibling of Filed. Both entry points show why Taken cannot be chosen. Cancelling leaves all six files unchanged.

After moving to Filed and restarting, the original path was absent and the note reopened with its links and picture rebased. Opening the backlink led to Guide book with both incoming references updated. All six paths and contents matched independently specified expectations, including code, aliases, titles and line endings. The same test with an injected interruption before writing initially lost the Retry alert on iPhone. The compact sheet now owns this alert. A single Retry on both devices produced the same six files as a successful move.

Before the change, explicit relative wikilinks produced zero backlinks and the outgoing link offered to create a note. [NeighborhoodTests](../Tests/TolariaCoreTests/NeighborhoodTests.swift) checks resolution against the referring folder, duplicate titles, live edits, removal, percent-encoded paths, a literal percent spelling and paths outside the vault. The body link index continues to cover wikilinks. Markdown links are checked separately in the persisted files.

### Keeping Properties open during a move

Moving the linked note used to expand a half-height iPhone sheet by 338 points. The regression test measures the close button before and after the operation, allowing three points for rounding. After moving the sheet outside the document session, both readings were 438.17 points at half height and 100.17 points when expanded. The iPad inspector held at 49 points. The half-height check also passed after Retry and Undo.

For Undo, move the linked note while Properties is open, wait for Filed and tap Undo in the notice. The folder returns to Personal. Close Properties and reopen the original note after restarting. Both simulators restored the original editor text and all six original file paths and hashes, including both sides of the link.

## Choosing Type and Status in Properties

[InspectorOverviewTests](../UITests/InspectorOverviewTests.swift) uses a disposable copy of Personal with seven Type documents. Give Meeting and Idea a status list containing Draft, In progress and Done. Set the status of Monday reflections to Awaiting review and Letters in the city to DONE. Leave Launch meeting at Meeting and In progress. The two upper rows previously opened a floating menu and a separate form. They now expand inside Properties. Opening Type also closes the Folder choices.

The original full editor offered the Type's three statuses as one string. [InspectorCompletionTests](../Tests/TolariaCoreTests/InspectorCompletionTests.swift) checks spelling, duplicates, punctuation, priority and the limit of eight alternatives. The full Status form and the inline picker use the same choices. On both 18.6 simulators selecting Draft in the form, cancelling and then choosing the current status in place left all 17 files unchanged after restart.

In separate runs, change Status to Done or Type to Idea, close Properties, send the app to the background and restart. Both devices reopened the changed value. The other field, relationship, Markdown, checkboxes and all 16 neighboring files matched their original bytes. Type choices kept the close button in place. Accessibility Large uses individual stacked choices. Its first iPad run exposed wrapping in the labels and truncation in the current value despite accessible option targets.

### Accessibility text sizes in Properties

[TabletLayoutTests](../Tests/TolariaCoreTests/TabletLayoutTests.swift) covers every integral window width from 615 through 1,600 points. At accessibility sizes the inspector takes up to 48% of the width, capped at 390 points. The editor keeps at least 335 points. The list stays visible only if the editor beside it can keep 390 points. Standard text keeps the original widths.

At Accessibility Large, the iPhone fields had been 46 points high. The iPad's 268-point-wide Status field broke the name across lines and truncated the current value. The new layout stacks labels above values. In portrait on the 820-point iPad, the field measured 358 by 101 points and showed In progress in full. The editor's time now appears below Type and Status at accessibility sizes. The header control grew from 44 to 70.5 points and stayed tappable. Check both panes when changing sizes and opening the inspector. The largest text size and VoiceOver still need device checks.

## Changing one relationship in Properties

[InspectorBacklinkTests](../UITests/InspectorBacklinkTests.swift) requires a fresh disposable Personal vault for each replacement run. Set `TOLARIA_ISOLATED_RELATIONSHIP=1` in the UI test runner only for that copy. On iPhone and iPad 18.6, open Launch meeting and expand Properties. Tap Edit or the circular arrows beside Launch plan. The checked note is unavailable and the meeting itself is absent. Go back without changing anything, then search for Dolomites. Choose the note in Travel and restart. The independent link to Launch plan in the body and its backlink should still work.

Both simulators reopened the changed relationship. Only the Belongs to line changed in the 17-file sample. A second run added Work/Dolomites in July.md alongside Travel/Dolomites in July.md. The picker showed both paths. Choosing Travel in a list kept an empty slot and a second link with the alias Read this. The saved files matched the expected contents byte for byte after restart.

[RelationshipTargetTests](../Tests/TolariaCoreTests/RelationshipTargetTests.swift) covers aliases, a missing target, empty list positions, duplicate titles, unsupported paths, stale row order, self-links, repeated targets and the difference between a scalar and a one-element list. An explicit replacement keeps an alias and drops a fragment that referred to the old note. A changed header invalidates the picker. The action uses the latest body after pending edits settle.

## Returning from a linked note

Run the three history checks in [LinkTapTests](../UITests/LinkTapTests.swift) with `TOLARIA_LINK_HISTORY=1` in the UI test runner. For each run, make a fresh disposable copy of Personal. Keep the header and title in Work/Launch meeting.md and replace the rest with 110 tasks like `- [ ] [[Launch plan]] - Station 1`, numbered from 1 to 110.

1. Scroll down in the editor. Record a visible task, its label and its height from the top of the editor. Long press its link and choose Open. Use system Back on iPhone or More → Navigation → Go Back on iPad. Check that the same task returns within three points of its original position with the keyboard closed.
2. Repeat in reading view with a tap on the link. Then give the test vault the unique name Passage and repeat using `[Launch plan](tolaria://passage/Work/Launch%20plan.md)` in place of each wiki link. The test should stay in reading view and leave all 17 files unchanged.
3. On a fresh copy, check the first task and follow the second link. On iPhone, cancel an edge swipe and verify the project stays open before completing a second swipe. On iPad, use Go Back. Check the first task, use Go Forward to return to the project, restart and inspect the meeting again. Only the first checkbox should differ on disk.

[NativeHistoryTests](../Tests/TolariaCoreTests/NativeHistoryTests.swift) covers repeated visits, moves, missing files, changed text and delayed navigation. [ReadRetryTests](../Tests/TolariaCoreTests/ReadRetryTests.swift) checks retries including a jump over multiple notes.

## First interaction during startup

[StartupInteractionTests](../UITests/LibraryFlowTests.swift) uses an isolated copy of the 110-task meeting described above. Enable `TOLARIA_STARTUP_INTERACTION=1` only for this fixture. On each device, open the app four times and tap the meeting as soon as the row appears. Verify the file name through accessibility and the last task in the live editor. Compare the original 17 files after the run.

For a controlled handoff, also set `TOLARIA_DELAYED_PREVIEW=1` in the Debug test runner. Each test first opens the live vault to prime the cache. The test then sets the existing six-second preparation delay for the second launch.

- Press the meeting while the preview is visible and release after indexing. The live meeting should open. Repeat with a drag away from the row. The list should stay open and the next tap should work.
- Press New Note across the same transition. Type Morning train, finish editing and verify that the vault has exactly one additional note. Its heading should contain the typed text. Compare all preexisting files.
- Tap Search in the preview and find Launch meeting when Quick Open appears. Select the result with the path Work/Launch meeting.md. Check the same live body.

[StartupPreviewTests](../Tests/TolariaCoreTests/StartupPreviewTests.swift) checks older cache entries, safe badge metadata, the first pending action, changed vault identity and a missing file. The editor always loads current content. Neither note bodies nor remote picture URLs are needed for the badges.

## Confirmed deletion during another read · W06, W07, V12, R05

Use a disposable vault with four Inbox files. Name them `Field.md` and `QA Bulk <tag> A.md` through `QA Bulk <tag> C.md`. Set `TOLARIA_BULK_FIXTURE` to the tag in the Debug simulator test runner.

- Run [IndependentBatchTests](../UITests/IndependentBatchTests.swift). Swipe A to organize it. While its read is delayed, select B and C. Confirm deletion. Undo appears but remains disabled while A is pending. When A fails, only A should return. Dismiss, relaunch, undo once and relaunch again. Compare every original byte.
- During the same test, add an unrelated invalid UTF-8 Markdown file after selecting B. Verify B and C disappear from storage and Undo appears before removing the invalid fixture. Move that fixture outside the vault before relaunch, which performs a full index.
- Interrupt refresh after publication. Done should reconcile the change and one Undo should restore the pair. Separately, [BulkRetryTests](../UITests/BulkRetryTests.swift) interrupts before commitment. Retry must use the confirmed selection.
- On Release, use [ConfirmedDeletionTests](../UITests/ConfirmedDeletionTests.swift) for cancellation and confirmation, and [RestoredNoteTests](../UITests/RestoredNoteTests.swift) for the open editor. Check that Undo restores exactly one row per original note.

[FlagBatchTests](../Tests/TolariaCoreTests/FlagBatchTests.swift) checks an overlapping selection, a case-only parent rename, duplicate aliases, a changed line ending, a recreated target, a different root, an unreadable sibling and recovery after an interrupted transfer. Ordinary readback updates only affected paths. A spelling or file-type mismatch requires a new inventory. Git exclusions and final journal publication still use shared coordination.

## Deletion confirmation placement · L34, L35, W06, W07

Use the four-file disposable fixture above. Run on a compact phone and an iPad in split view. The phone should present a system action sheet. On iPad the confirmation should stay beside the control that opened it, with no overlap between the destructive action and the initial touch.

- [ConfirmedDeletionTests](../UITests/ConfirmedDeletionTests.swift) selects two new notes. Check that the confirmation points to the selection bar's trash button. Cancel and verify both notes are still selected. Confirm and use one Undo to restore both. On iPad, also select Field by itself in portrait, rotate into landscape and open the same confirmation. Dismiss it, tap Done and verify that Field remains and Undo is absent.
- [NoteSwipeFlowTests](../UITests/NoteSwipeFlowTests.swift) reveals the trailing actions. Check that Delete presents beside that row even as the swipe tray closes. Cancel and check that the row is tappable and there is no Undo.
- [RestoredNoteTests](../UITests/RestoredNoteTests.swift) deletes from More in the open editor. Check that the confirmation stays by More. Undo and reopen the saved note after relaunch. A separate command palette check dismisses the confirmation and compares the original editor content.

The UI tests log the source and destructive action frames on wide windows. Check both rectangles as well as the screenshots. Run the delayed swipe case above to verify confirmation and Undo while another file read is pending.

## Row continuity during selection · L34, L35, L57

Use [SelectionBarTests](../UITests/SelectionBarTests.swift) on iPhone and iPad. Start with a visible thumbnail and enough notes to scroll. Hold a note, then drag horizontally across three quarters of its width. Verify that the count stays at one, the thumbnail stays visible and no swipe action opens. Tap the title twice to clear and restore the checkmark. Done should return to the same row and the original Compose position. Repeat with a row near the lower edge and enlarged text.

Record [the delayed deletion scenario](../UITests/IndependentBatchTests.swift) with the motion probe. Watch two unaffected notes above the selected pair as selection starts and after deletion. Their title and icon should each appear once. Check for visible normal and selection rows within eight points of the same top edge in the same frame. Review any overlap against the recording. The probe changes roles when a checkbox appears, so a new probe ID alone does not mean the row was replaced. Verify that Undo and restart recover the original files.

## Folder names, links and Undo · L40, W22, W23

Run [SidebarCreationTests](../UITests/SidebarCreationTests.swift) with `TOLARIA_FOLDER_FIXTURE=1` in the UI test runner. Use a disposable local vault. Start each write scenario with a fresh copy. The fixture has four files and an empty directory.

- `Field/Maps/Stop.md` has the heading Stop, `![Lake](../lake.png)` and `[Guide](../../Guide.md)`. Include a PNG at `Field/lake.png` and an empty directory at `Field/Maps/Empty`.
- `Guide.md` links to `[[Field/Maps/Stop#View|map]]`, `[Stop](Field/Maps/Stop.md#View)`, `![](Field/lake.png)` and `[[Field notes/Keep]]`. Repeat the first target inside inline code. Use CRLF line endings here and LF in Stop.
- `Field notes/Keep.md` is an unrelated note. Its path and bytes must stay unchanged.

In the sidebar, hold Field. Try creating maps or LAKE.png. Both already exist under that parent. Field notes is an available child name even though it exists at the root. Create it and check both locations after restart. For Rename, try the current name, field NOTES, Guide.md and CON. Check the disabled button and the error below the field. The unchanged name needs no warning. Cancel without a write.

Rename Field to Field trip. Reopen Stop, compare links and hash the image. Only the three live references into Field in Guide should change. Spaces in Markdown destinations become `%20`. Keep the code span, line endings and empty directories. On another copy rename, restart, choose Undo and restart again. Compare every path and byte with the original inventory. [VaultOperationTests](../Tests/TolariaCoreTests/VaultOperationTests.swift) also exercises redo and ambiguous links. [VaultOperationSafetyTests](../Tests/TolariaCoreTests/VaultOperationSafetyTests.swift) covers interrupted writes and a new child appearing before Undo.

## Thumbnail continuity on Undo · L23, L40, L57

Use the folder fixture above on both iPhone and iPad. Run `testUndoAfterRelaunchRestoresTheWholeFolder` and record the screen from the first relaunch until the second. Before choosing Undo, locate Guide, Stop and Keep. Both Guide and Stop show the lake. Compare frames while the menu closes and the old path replaces the new one. The menu may cover a picture. As soon as Guide is visible again, look for a blank space beside Stop or overlapping titles. Track the vertical center of the icon beside Keep. It should stay level through the move. Exclude the app's termination and launch frames from that comparison.

Repeat with an edited image and after switching vaults. Check that the row never borrows a preview from a different note or vault. At accessibility sizes there should be no thumbnail column. [NoteThumbnailTests](../Tests/TolariaCoreTests/NoteThumbnailTests.swift) covers the request identity and the bounded Markdown excerpt. Use the screen recording to check the visual result.

## Folder deletion and restoration · W24, W25

Use the disposable Field fixture described above. Run [FolderDeletionTests](../UITests/FolderDeletionTests.swift) on iPhone and iPad with `TOLARIA_FOLDER_FIXTURE=1` in the UI test runner. Each deletion starts from the original tree.

- Hold Field and choose Delete folder. The full path and warning belong to that folder. On iPad the popover should point at the row. Dismiss outside it on iPad or use Cancel on iPhone. Check the original files after relaunch.
- After Cancel, read the rows top to bottom. Field should be followed by Maps, then Empty, then Field notes at the original indentation. Compare [VaultDiskTests](../Tests/TolariaCoreTests/VaultDiskTests.swift) for nested folders with similar prefixes and numeric siblings. Check the same path order in the Move picker.
- Select Field, then use More → Command Palette. Submit Delete Folder with Return. The alert names Field. Confirm and check that All Notes shows Guide and Keep, with no Stop. Repeat from the sidebar context menu.
- Compare the directory inventory after deletion. Only Guide and the Field notes subtree should remain. Restart before choosing Undo in More, then restart again. Open Stop and compare all files and directories including the empty folder, the PNG, CRLF and LF endings.
- For the collision case set `TOLARIA_FOLDER_COLLISION=1` in the runner as well. In the disposable vault, create a different Field directory containing Outside.md after deletion and before relaunch. Check that Undo leaves Outside.md intact. The alert should mention changed files and conflicting names. Dismiss it, move the incoming directory to Elsewhere outside the app, then reopen. Choose Undo again and verify the original subtree, unmodified sibling and Elsewhere/Outside.md after a further restart. Moving the incoming directory aside is an explicit action by the test fixture owner. The app must leave it untouched.

## Typography in the editor and list · L52

Use the Personal fixture on both devices. Capture Inbox and open Launch meeting. Compare the same words at the same display scale, since the prototype frame and the simulator can have different widths.

- Compare the title, first paragraph and Next steps with the prototype before and after focusing the editor. On iPhone the default sizes are 32, 17 and 21 points with −1.1, −0.24 and −0.6 points of additional spacing. On regular-width iPad the corresponding sizes are 33, 17 and 21 with −1.3, −0.3 and −0.5 points.
- Compare styled text with reading mode. Check that the code font remains monospaced, then switch to source and back. Compare the Markdown bytes after closing the note.
- Resize the iPad window across the compact boundary. Change Dynamic Type while the note stays open. At accessibility sizes the list and document should grow without negative tracking. Check that the checklist buttons remain separate.
- Run [MarkdownLayoutTests](../Tests/TolariaCoreTests/MarkdownLayoutTests.swift) for metrics and [TaskAppearanceTests](../UITests/TaskAppearanceTests.swift) for checklist geometry, reading mode and toggles.

## Favorites alongside other list actions · W17, V12, R05

Use [PreparedFavoriteTests](../Tests/TolariaCoreTests/PreparedFavoriteTests.swift) and [IndependentFavoriteTests](../UITests/IndependentFavoriteTests.swift). In a disposable vault set `TOLARIA_BULK_FIXTURE` on the UI test runner. Seed three plain Inbox notes named `QA Bulk <tag> A.md`, `QA Bulk <tag> B.md` and `QA Bulk <tag> C.md`, with matching titles and CRLF bytes. Include an archived favorite at index 7. Use a fresh vault for each scenario.

- Delay A’s Organize read in the Debug simulator. Star B and organize C while A is waiting. Restart at the failure alert without touching Done. A must still be in the Inbox, B should be starred with index 8 and C should be organized. Undo twice and reopen. Compare the original bytes of every file. An Undo notice can clear when another operation completes, so its presence alone cannot prove persistence.
- Star A and then B. Reopen, verify the sidebar order and compare the files before Undo. A and B should have indexes 8 and 9. The archived favorite stays unchanged. After both undos and relaunch, all files should match the originals.
- Repeat on the Debug simulator with the readback and dismissal failures in the test. The next star must wait for a current index. Confirm the saved indexes and order again. Use [PendingRowTests](../UITests/PendingRowTests.swift) for successive opposite taps and Retry before and after publication.

## Type definitions and templates

Use a fresh disposable vault per test. Set `TOLARIA_TYPE_FIXTURE=1` in the UI test runner. Seed it with two Type definitions, Project before Procedure. Give Procedure the sidebar label Guides, the property Priority set to Medium and a Belongs to link to Atlas. Include the Project note Atlas.md with a link to procedure.md and the Procedure note Check.md with its own Priority value of Low. Use the same fixture on iPhone and iPad.

- W26 checks that an equivalent name and occupied file prevent creation. Create Session, reopen and undo.
- W27 opens Edit from the sidebar context menu. Change Guides to Handbooks, add a two-line checklist template and change the default Priority to High. Relaunch and create a Procedure. Check the template, High and the link to Atlas. The older note must still have Low.
- W28 checks that renaming Procedure to Project is unavailable. Rename to Playbook, reopen Guides and check that Check.md is still there. Undo and compare the files.
- W29 moves Guides above Projects. Reopen, check the top boundary and undo.
- W30 and W31 cancel deletion once and then delete the definition. The existing Procedure note should remain available with a missing-Type warning. Undo after a restart should restore the original label and clear the warning.

Compare the entire vault with its initial bytes after Undo. For W27 compare against the expected definition and new note as well as the unchanged files. These checks cover normal restarts. A forced interruption during a write needs its own recovery check.

## Local timestamps

Run [TimestampSuggestionTests](../UITests/TimestampSuggestionTests.swift) with `TOLARIA_TIMESTAMP_FIXTURE=1` and an isolated Time log.md containing a heading and bold text. Insert the date with `/today`, undo and redo, accept `/clock` with Return and tap the suggestion for `/timestamp`. Reopen the note. Compare the three values with the local clock during the test and verify the preexisting content including front matter byte for byte.

## Release checks outstanding

- Verify iOS 26 navigation, materials, transitions, the full icon catalog and the scheme-driven UI tests with a matching runtime. Check physical phone and tablet, external keyboard, VoiceOver, compact multitasking and the oldest deployment target.
- Follow the [signed upgrade and recovery plan](SignedUpgrade.md). Rehearse a signed upgrade with backed-up disposable data, including the vault catalog, Keychain, Files bookmarks, a deferred write and a pending conflict. Verify real provider revocation and reconnection, real GitHub authorization, private clone, network recovery and push.
- Check consent changes, symbolication and diagnostic delivery under an approved release configuration. The optional crash driver compiled against the pinned SDK in an isolated local build. Its delivery path has not been exercised.
- Validate a signed distribution and rollback path. The current Stable and Alpha preference does not install a new native executable. An Expo update cannot carry the Swift app. No production cutover, TestFlight submission or channel change was made.

## Reordering favorites · W18, R05, V12

Use [PreparedOrderTests](../Tests/TolariaCoreTests/PreparedOrderTests.swift) and [FavoriteMoveTests](../UITests/FavoriteMoveTests.swift). In a disposable local Inbox create QA Bulk May A.md, B and C with their matching headings, a separate Field.md and an archived favorite Old.md at index 7. Use CRLF on the three May notes. Give B and C indexes 3 and 5.

- Set TOLARIA_ORDER_FIXTURE to May. Move C above B. Restart and check C at index 0, B at 1 and Old still at 7. One Undo and another restart must restore every byte.
- In Debug, hold an unrelated Organize swipe on A. Move C before A fails, then restart without dismissing the failure. Separately, interrupt the first refresh after publication, tap Retry and verify the move occurs once.
- For the duplicate title test set TOLARIA_DUPLICATE_ORDER_FIXTURE to May and give B and C the same heading, Review. Check the paths in both rows and the accessible labels. Only the upward move is available on the last row. After moving and restarting, only the downward move is available on the first. Verify both file indexes before Undo.
- Interrupt a journal write, recover and replace an unchanged member. Retry must reject the changed membership. A later archive may follow only the recorded bytes. Include a physical provider and an open composition on iPad in device checks.

## Saved views on iPhone and iPad (W33–W36)

Use a new local vault for each method of [ViewSidebarTests](../UITests/ViewSidebarTests.swift), including its [editing cases](../UITests/ViewDefinitionTests.swift). Set `TOLARIA_VIEW_FIXTURE=1` on the test runner. Use English, start in Inbox and keep an original copy outside the vault.

- Add Atlas.md with status Active and Beach.md and Spring.md with status Done. Use YAML front matter and a heading matching each filename stem.
- Create two definitions named Reading at `views/open.yml` and `.laputa/views/done.yaml` with orders 4 and 9. Use an all group containing one status equals rule, Active and Done respectively, and sort by title ascending. Include a book icon, a color, an order comment, an unknown field and CRLF line endings. Add an unfiltered Library at `views/all.yml` with order 20 and an unrelated `.laputa/user.txt`.
- Check the path subtitles. Move the second Reading to the top, then verify its filter, boundary action and the new orders 0, 1 and 2. Repeat with the sidebar motion probe. Check the iPad popover position for Delete, dismiss once and then confirm. All Notes should become selected and only the legacy definition should disappear.
- From the first Reading row, choose Edit view. Append “ List”, change Active to Done, select descending order and add status to the displayed properties. After saving, check that Spring precedes Beach and Atlas is absent. Separately cancel after changing the filter and check that only Atlas appears.
- Copy the vault again at the “Saved views after restart” attachment. Compare every path and byte against the expected change, including comments, line endings and unknown fields. After Undo and a second restart, or after cancellation, compare with the original copy. [SavedViewOrderTests](../Tests/TolariaCoreTests/SavedViewOrderTests.swift) covers conflicting definitions, occupied paths and selection during history replay.

## Note width and inheritance (W38)

Run [NoteWidthTests](../UITests/NoteWidthTests.swift) on iPhone and iPad with `TOLARIA_WIDTH_FIXTURE=1` on the test runner. Each method needs a fresh local vault with no preferences. Use English and start in Inbox.

- Give Atlas.md and Beach.md the same heading, Launch meeting, and several lines of body text. Use CRLF and a status property with an inline comment. Only Beach.md has `_width: normal # fixed`. Add Tasks.md with `_width: [wide]` to check preservation of a collection.
- Open Atlas and choose More → Appearance. Verify that Set Icon is available and the menu has no width controls. Recheck with the inherited wide default and the explicit normal override in the second fixture. Compare the original Markdown bytes after each visit.
- In the second fixture choose Wide as the default in Settings. Capture the per-vault preferences JSON after restart and record its inode and modification time. Set Wide again and compare both the bytes and file identity. Atlas should inherit Wide and Beach should retain Normal. One Undo and a restart should restore Normal, remove the newly created preferences file and leave all notes byte-identical.
- [NoteAppearanceTests](../Tests/TolariaCoreTests/NoteAppearanceTests.swift) covers equal effective widths with distinct overrides, unknown and structured data, raw composition and exact source matching. [PreferenceUndoTests](../Tests/TolariaCoreTests/PreferenceUndoTests.swift) covers an externally changed preference file.

### Note list, sidebar and Properties controls

Use a disposable local Inbox with Current.md and set `TOLARIA_TOOLBAR_FIXTURE=1` for the UI test runner. Run [ToolbarTargetTests](../UITests/ToolbarTargetTests.swift) on iPhone and iPad. Check that the Settings, Sync and vault controls remain individually reachable, the iPad column controls meet the same 44 × 44 point minimum and closing Properties returns to the editor. On iPhone the trailing Properties control resizes the sheet. On iPad it adds a property.

Run [VaultToolbarTests](../UITests/VaultToolbarTests.swift) to verify that More is the only trailing note list action, the sidebar folder menu contains Sync and the vault menu opens at the largest text size. On iPad scope the absence check to the note list navigation bar because the sidebar can appear alongside it.

### iPad sidebar controls

At standard text size, start with the note list and editor in portrait on an iPad mini or 11-inch Air. A window of at least 904 points also opens the sidebar by default. Show the sidebar and use the Settings button by its accessibility identifier. Verify that Settings appears on first open, after relaunch and after Undo. The sidebar stays at its final origin while the list moves over it. Run [TabletPaneFlowTests](../UITests/TabletPaneFlowTests.swift) to verify collection reselection, arrow-key routing while the list is hidden and divider dragging in landscape. Confirm that the editor text is still present when the library returns.

Press Down immediately after showing the sidebar in portrait. On a 744-point mini the list is hidden and the detail pane must remain empty. On an 820-point Air the list stays visible and Down opens a note. Select Inbox to show the note list. Its first note should open automatically. With at least two rows, Down should advance to the second note. Choose Inbox again and verify the first note returns. The list keeps its keyboard handler mounted and unregisters the arrow commands as soon as the list becomes unavailable. In landscape, drag to the editor-only stage and back. The Compose button must be interactive once the divider has snapped into place, with the original editor width and typed text preserved.

In portrait, run `TabletPaneFlowTests.testAccessibilityFollowsTheVisiblePaneInPortrait`. With the note list visible, check that More is reachable and that the folder menu and the sidebar Inbox row are absent from the accessibility tree. Show the sidebar and verify that the folder menu is reachable. Below 801 points More and Compose should disappear. At 820 points verify that Types fits on one line beside two separate 44-point buttons. Repeat with accessibility text and check that long headings leave room for the actions. Return to the list, expand the editor, then restore the list. In a wide window where both columns fit, verify that both toolbars remain available. On a device, repeat the sequence by swiping through controls with VoiceOver.

#### Check the sidebar button during a slide · L11, L12

Use an 11-inch iPad Air in portrait with default text size, light appearance and motion enabled. Make a screen recording in an optimized build. From Inbox show the sidebar, tap Inbox, show the sidebar again, then tap its bottom button. Repeat the first sequence. Play back frame by frame.

- The bottom button should stay in place until the note list slides over it. In an 820 × 1180 point window the icon is centered near (106, 1129). Check it while the exposed sidebar is at least 190 points wide. The button should also appear as soon as the list uncovers it on the return trip.
- Run `TabletPaneFlowTests.testAccessibilityFollowsTheVisiblePaneInPortrait` on the same layout. The button should leave the accessibility tree when covered and return with the sidebar. Verify the hidden pane does not consume arrow keys with `testHiddenListYieldsArrowKeysToTheVisibleSidebar`.
- Repeat with a Type definition in a disposable vault and run `TypeDefinitionTests.testTypeKeyboardLeavesTheCoveredWorkspaceInPlace`. Check the button, the first visible Type and the divider while the keyboard opens over the sheet. Test on hardware with VoiceOver separately.

### External changes during editing

Use a disposable local vault with a single Markdown note. Open it for editing, replace its file atomically from a second process, type in the editor and wait for the conflict banner. Continue typing and choose Keep both. Add more text in the same editor and relaunch. Compare both files byte for byte. The original path should contain the external replacement, and the copy should include the edits from before and after the action.

Open the original again. Replace its file externally, type until the banner appears and add more text. Allow autosave to run, then terminate without choosing an action. Relaunch twice and verify that exactly one new recovery file contains the latest draft. Check that the first copy and the second external replacement are intact. Repeat with a real provider to check the timing of file coordination.

### Reopening a linked folder · V09, V10

In a disposable simulator, set `TOLARIA_FOLDER_FIXTURE` to the name of a local Files folder such as `QAImport442A` containing `Aster.md`. Run `LocalFilesTests.testSelectingTheSameFolderTwiceKeepsOneVault`. After two selections and a relaunch, Vaults should contain one selected entry for the folder. Check the original file, the local copy and the single bookmark.

`FolderImportTests` also covers switching back from a different vault. A selection is committed after the working copy is read. Independent edits on both sides must still trigger a conflict. The suite checks duplicate registrations, damaged grants, a missing working copy and two unrelated folders with identical names and content. A registered grant that cannot be read can prevent linking another folder until the link is repaired or removed from the list. Real third-party providers and iCloud require separate testing.

### Collection filter and Quick Open · L26, L27, L55

With a disposable Inbox containing a visible note, run the search checks in `LibraryPresentationTests`. In portrait, compare the filter at the standard setting and the largest accessibility text size on iPhone and iPad. From More, choose Filter this list. The field and its Cancel button should be vertically centered with separate touch targets. Enter a query with no matches and tap ×. Confirm that the same note, Search and New Note return. Press Return with a query in the filter. Tap near the top edge of the capsule and confirm the keyboard returns with the query intact. Also open Quick Open from Search and check that its iPhone Cancel button still dismisses it. iPad uses the native search drawer for Quick Open.

Run `testQuickOpenAcceptsTypingAfterOpenAndReopen` from a fresh launch. Type without tapping the search field, cancel and repeat with a different word. The second query should contain only the new word. After dismissing search again, verify that More is the only trailing control in the list. Run `VaultToolbarTests.testListShowsMoreWithoutSync` and `testSidebarSyncOpensVaultOptions` to check the list menu and the sidebar cloud independently. On iPad, Cancel dismisses Quick Open. Open Search above a draft ending in Sea. After Cancel or ⌘. type side without touching the editor. Verify that Seaside appears in the original draft.

For the first iPhone opening, compare a recording of the optimized build with the frame trace from `testBottomSearchSharesTheListWidthWithCompose`. Check for list movement in both halves of the system presentation. Record the first visible motion and the first visible caret separately, including two repeat openings. Use the same device, keyboard and vault for each comparison. A visible caret alone does not measure input latency.

### Wrapped paragraphs · E01, E09, F14, F15, F19

In a disposable vault, place these two Markdown files in the Inbox. Launch in portrait, set `TOLARIA_WRAP_FIXTURE=1` for the test runner and run `WrappedParagraphTests` on both devices.

**Wrap checklist.md**

```markdown
# Release checklist

- Confirm the room and send the revised agenda to everyone joining the workshop on Friday morning.
  * Check the projector and the audio before the first speaker arrives.
    + Leave a spare adapter on the desk beside the projector.
12. Share the launch plan with the design team and invite feedback before the next review.
> Keep the first session short so everyone has time to try the new editor and ask questions.

- [ ] Send the final schedule to all participants and confirm the time with each speaker.
```

**Wrap highlight.md**

```markdown
# Review

  12. ==Review the release plan with the design team before the workshop, confirm the meeting room and send everyone an updated calendar invitation with the new time and location.==
```

The highlighted paragraph isolates the text from the number. Compare its first and last left edges at default and XXXL sizes. The tolerance is three points. In the checklist, inspect the three marker shapes and the full-height quote bar, including in the reader. Switch to raw Markdown, return, type in the wrapped item and undo. Compare both saved files with the fixtures byte for byte. `ReadingDocumentTests` also covers tabs, a deeper level, a padded number and source offsets.

### Interrupted conflict review · L06, V23, V25

Use a disposable manual Git vault with AutoGit off, a local commit and a note named `Plans.md`. In a stopped simulator, seed the vault's entry in `Documents/.tolaria-mobile-config/sync-history.json` with the following React Native record. Use the actual disposable vault ID as the key.

```json
{
  "status": "diverged",
  "lastSuccessAt": 1798400000000,
  "lastFailureAt": 1798400100000,
  "phase": "fetch",
  "error": null,
  "lastCommitId": "01234567",
  "pendingRevision": 5,
  "pendingPaths": [
    {
      "path": "Plans.md",
      "revision": 5
    }
  ]
}
```

Run `InterruptedConflictTests` with `TOLARIA_CONFLICT_UPGRADE=1` in the UI test runner environment. On both launches, check that the note list has only More on the trailing side. The sidebar cloud should announce the conflict and open Sync with the review message. Do not start a network transfer. Compare the note bytes and the repository HEAD with their initial values.

Run `AutomaticSyncPolicyTests` to cover backup recovery, legacy failed and pending records, a local checkpoint, retry failure, an unreadable history and the successful sync that releases the review requirement.

### Recovering access after an edit · V09, V13, V21, V22, V26

Use a disposable simulator in English with `TOLARIA_SYNC_ACCESS=1` on the test runner. Turn off AutoGit. Use only a synthetic manual Git vault and a disposable local Files folder. Never pair a real account in these checks.

1. With the app stopped, use the test repository URL `https://github.com/example/tolaria-sample439.git` for the manual vault. Confirm that GitHub sign-in is simulated and that the repository cannot receive a push. Seed the active Git vault's history with status `pending`, error `authentication`, a previous success and a pending path. Run `SyncAccessTests/testGitHubSignInIsReachableFromThePausedVault`. Check the sidebar and Sync sheet, open GitHub, pair with the simulated account, return from the Home Screen, then navigate back to Sync. Verify that pending work, its revision, the local commit and the earlier success time survive pairing. The test should never attempt a push.
2. In a separate fixture create a folder matching `QAImport[A-F0-9]{4,12}` in the simulator’s local Tolaria container. Write `# Aster`, a blank line and `Coastal meadow.` to Aster.md without a final newline. Set `TOLARIA_FOLDER_FIXTURE` to that folder name and run `LocalFilesTests/testPrepareLinkedFolderForAccessRecovery`. Keep the new bookmark and the working copy.
3. With the app stopped, set the linked vault’s history to `failed` with error `local` and leave the Git record intact. Run `SyncAccessTests/testFolderWarningSurvivesTypingUntilWriteback`. Check that the warning remains after editing. After Sync now, compare both notes byte for byte, verify the Git entry is unchanged and read the history using the mobile parser.

These tests simulate prior failures. Test actual access revocation, provider recovery and repository permissions separately with disposable accounts and hardware.

## In-note Find, Replace and keyboard focus · E07, E10, L30, L55

Run [FindInteractionTests](../UITests/FindInteractionTests.swift) on iPhone and iPad in a disposable vault. Each test creates a note. Leave the list visible in the regular iPad layout.

1. Open Replace in Note, search for `plan` and type `draft` in Replace. Press ⌘F and type `n` without tapping the query. Verify that Find shows `plann`. The previous build dropped the keystroke on both simulators.
2. Press ⌥⌘F and type `i`. Check for `planni` and the retained replacement `draft`. The Markdown must stay unchanged.
3. At Accessibility Large, check that Done is reachable directly when typing. In an editor narrower than 600 points, look for Undo and Redo inside More. Inspect the replacement field and actions with the keyboard open. On the iPhone the old label broke after “Re”. Check the field widths, single-line action labels, button targets and dismissal.
4. Run the [pane tests](../UITests/EditorPaneTests.swift) for the active match and Replace focus. A pane round trip should keep the second match selected or let typing continue in Replace, depending on the starting state.

Use a physical keyboard to check repeated commands, including the first key after reactivating the app. Simulator events alone cannot confirm hardware behavior.

## Editing history in the compact menu · E01, E07, L55

Run [HistoryMenuTests](../UITests/HistoryMenuTests.swift) with an iPhone or an iPad editor narrower than 600 points. The test selects Accessibility Large, creates a disposable note and types a heading. Open More and tap Undo. Confirm the editor returns to the exact original text. Reopen More, verify Redo is enabled, restore the heading and use Done. The original implementation could leave both commands disabled after typing. At standard size, run the toolbar checks and `LibraryPresentationTests/testTypingHistoryMirrorsTheCurrentNote` to exercise the same state through the direct buttons.

## Undo Rename during Find · L39, L42, L55, E05, E10

Use a disposable vault on iPhone and iPad. Run [FindInteractionTests](../UITests/FindInteractionTests.swift) and [AutoNameTests](../UITests/AutoNameTests.swift).

1. Create a note at Accessibility Large, type a heading and a body line, then open Replace in Note from More. Search for a word in the heading while automatic naming is pending.
2. Check that Undo Rename appears above Find, beside the pinned metadata. The metadata and Undo Rename should both respond to taps. The accessible name stays complete when the visible label shortens.
3. Tap Undo Rename and check the original generated filename and the heading. Reopen the note after restarting the app. Check that the generated name persisted and the heading still matches what you typed.
4. Check a folder move in Properties with [InspectorFolderTests](../UITests/InspectorFolderTests.swift). Folder changes keep their existing Undo control. [VaultFeedbackTests](../Tests/TolariaCoreTests/VaultFeedbackTests.swift) check that the receipt matches the requested rename of a Markdown file within the same folder.

5. Search for text that occurs twice, select the second match and type part of a replacement before Undo Rename. Finish the replacement without refocusing the field. Check that the first occurrence stays intact. Explicitly name an empty note during Find and confirm it survives leaving the editor and restarting.

## Keyboard, block previews and library controls · E06, B01–B05, F28–F31, L06, L10, L34

Use disposable iPhone and iPad vaults. Keep personal notes and accounts out of the test.

1. Run [AccessoryLayoutTests](../UITests/AccessoryLayoutTests.swift). Check direct Bold, Italic and Link, and inspect Headings, Lists, Insert and More for Phosphor icons. Dismissing a menu should leave the caret intact.
2. Run [VisualBlockTests](../UITests/VisualBlockTests.swift). Type a Swift fence next to a table. Tap each preview in turn and check that its neighbors stay rendered. Compare the saved Markdown before and after the round trip. Check wide grids, a leading emoji, an open Find bar, Mermaid and whiteboards. Retest equations with [EditorFormulaTestsUI](../UITests/EditorFormulaTestsUI.swift).
3. From inside a table, insert a row using More and undo it. Add a last column to an unbordered table. Run [MarkdownTableTests](../Tests/TolariaCoreTests/MarkdownTableTests.swift) to verify empty and whitespace-only edge cells with CRLF.
4. Run [LibraryChromeTests](../UITests/LibraryChromeTests.swift) and [VaultToolbarTests](../UITests/VaultToolbarTests.swift). The sidebar folder menu should show sync status, Sync and vault choices. The opposite swipe from the icon tray should leave the note closed. Check spoken action labels with VoiceOver on hardware.

### Favorite appearance · L34

On iPhone and iPad, swipe a sample note to reveal the icon tray. In both light and dark mode, the outlined star must have the spoken label Add to Favorites. Tap it, reveal the tray again and verify the filled star and Remove from Favorites. Sample the star and the surrounding tile against the React Native palette's `textInverse` and `primary` roles. Check that the center of the star switches from the tile color to the icon color. Remove the favorite and compare the file with the original.

### Cell selection in the styled editor · B03, L10, F28–F31

Run [VisualBlockTests](../UITests/VisualBlockTests.swift) on iPhone and iPad. Tap the cost below the multiline header. Typing 7 should change 42 to 427 and preserve the escaped pipe, emoji, other rows and text outside the table. Hide the keyboard and check the new preview. In a separate note, scroll a ten-column grid to the last column. Tap 10 and type 0. Check the original header and all preceding cells, then dismiss the keyboard. The last column should still be visible with the value 100. Tapping the first header should still support the row and column actions and Undo.

### List previews for table notes · L23

Use [NoteRowPreviewTests](../Tests/TolariaCoreTests/NoteRowPreviewTests.swift) to compare the saved and live previews. Preserve a literal pipe in prose, a link alias and escaped pipes in headings. Run [VisualBlockTests](../UITests/VisualBlockTests.swift) on iPhone and iPad and check the table summary before and after relaunch. The Trip expenses row should show Name and role · Cost without the Markdown separator or the HTML line break tag.

### Code preview taps and keyboard history · B01, R07

Run [VisualBlockTests](../UITests/VisualBlockTests.swift) on iPhone and iPad. In Trip code, tap the space to the right of 42 on the last line of the Swift block and type 7. Check that the value is 427, the long comment and blank line are unchanged and the preview returns after Done. In Trip copies, tap between the space and cost in the second block, then insert net_. Dismiss the keyboard and tap the blank line above the edit. Insert // fee there. Reopen the saved Markdown and check that the first block stayed intact.

For the table history case, type part of the title with the external keyboard before editing with touch. Check the original title, insert a row, tap Undo, wait for Redo to be enabled, then use ⇧⌘Z and ⌘Z. Compare the entire source at each step. This exercises an already connected keyboard.

Check the first shortcut separately. Open Find with ⌘F, relaunch, open an existing table with touch, insert a row and tap Undo. Use ⇧⌘Z as the first external input to the relaunched app. On the iOS 18.6 simulator, XCTest sometimes reported sending this shortcut while UIKit logged no press for it. A separate simulator run sending keyboard events directly restored the row and then undid it on both devices. Repeat with a physical keyboard before claiming hardware coverage.

### New Note during a pending read · L04, L27, E03

Run [ReadCancellationTests](../UITests/ReadCancellationTests.swift) with an isolated Inbox containing two or more ordinary notes and the Note type definition. The compose case delays the read by 15 seconds. While Cancel is visible, tap New Note once. Within four seconds, the loading notice should be gone and the new editor should have a blank heading. Enter Fresh idea and the body Keep this new note, then tap Done. After relaunch, open the only matching row. Check the original files byte for byte and verify that the vault contains exactly one additional note with the typed text. In a vault missing the Note type definition, the first creation also supplies that definition.

The request replaces the pending note selection and waits for the current editor to finish saving. It checks the original vault and collection before it starts a new note. A later selection supersedes an earlier queued request. Check that Cancel, choosing another note, Search and timeout recovery remain usable. On iPhone, check the return to the sidebar too.


### iPad collection selection · L14

Use the disposable Type fixture with Check.md in Inbox, an Atlas project, two Guides and an empty Archive. Run the three collection checks in [TabletPaneFlowTests](../UITests/TabletPaneFlowTests.swift). In portrait select the second Inbox note and tap Inbox again. Verify the first row is selected and its note is visible. In landscape type into a new draft and select Archive with the keyboard up. Check that the editor clears, Projects opens Atlas and the draft survives relaunch. In the delayed-read test, open Check in Inbox. Select Projects, then choose Guides while Atlas is loading. Go Back once and verify Inbox and Check are selected. Go Forward once to return to the same Guide. Repeat manually with title sorting and a saved view. In compact navigation choosing a collection should stop at the list.

For a failed read, set `_sort: title:asc` on the Procedure Type. Give Check an earlier modification time than Launch meeting. Choose Guides and verify that Check opens first. In the disposable simulator vault, temporarily move Atlas.md outside the vault, then choose Projects. Restore the original file before tapping Retry. After Atlas opens, use More → Navigation → Go Back. Verify that Guides and Check return on the first tap. Go Forward should restore Projects and Atlas. Compare the files and modification times with the fixture after relaunch.

## Inbox accessibility · L55

Use a disposable vault with five root notes. Include one two-line preview, two dates or times, a custom Type and a folder. Leave the Inbox selected at launch. Set `TOLARIA_LIBRARY_AUDIT=1` on the test runner and run [LibraryAccessibilityTests](../UITests/LibraryAccessibilityTests.swift) on iPhone, once in each appearance. Check the count, previews, timestamps, More, Search and compose button. The test runs the entire system audit with no findings excluded. Compare the same notes in the cached list and after the workspace loads.

On iPad the system audits all visible panes together. Inspect the selected note’s preview against its tinted background, check sidebar counts, and open Search from the middle column. Run [LibraryPresentationTests](../UITests/LibraryPresentationTests.swift) for layout, including the largest text size. Verify the favorite star changes from outline to filled after favoriting. Check the accessible names with VoiceOver on hardware. An automated contrast check cannot establish reading order or focus restoration.

## New Note while saving · L31, E03, R03

Run [ComposeDuringSaveTests](../UITests/ComposeDuringSaveTests.swift) on disposable iPhone and iPad simulators. Set `TOLARIA_COMPOSE_SAVE=1` on the test runner. Use a fresh copy for each suite run. Start in Inbox with automatic naming enabled, the Note type definition in `note.md` and these root notes. Give Guide the latest modification date. Keep the six single-line files free of trailing newlines.

| File | Initial contents |
| --- | --- |
| Guide.md | Sea grass |
| Coast.md | Coast |
| Beach.md | Beach |
| Tide.md | Tide pools |
| Breakers.md | Breakers |
| Shells.md | Sea shells |
| Blank.md | A blank Note with an empty heading |

The simulator delays the named file’s save by six seconds. On iPhone, go Back during the edit. On iPad, use Command-S or let typing trigger autosave. Tap New Note before the save finishes. After 300 ms, check the progress notice and Cancel.

- Let the save finish. Verify the empty heading receives focus and type Lagoon, Return and Morning walk. Reopen both notes after relaunch.
- Tap Cancel or choose a different note. Verify the original edit persists without another untitled file.
- Cancel the workspace task during a held save to simulate an expired background task. Verify that the edit persists and no new draft opens.
- Interrupt the save of Breakers. Verify that Retry is immediately available in the note, the button is at least 44 points in each dimension and there is no alert to dismiss. Retry once. Check that the button stays disabled while saving and that the edit survives relaunch.
- Edit Beach with two immediate save failures. On iPad, leave Properties open beside it. Retry after each failure. Verify that the second attempt remains available and that the note reopens with the complete edit.
- Queue two favorite changes during a delayed read. Tap New Note, interrupt the first change and retry. Both changes should finish without opening a draft.
- On iPad, type more text as a heading becomes a filename. Cancel New Note while saving under the new name. Reopen `harbor.md` and verify the full word Seashore.

Compare the saved Markdown against the starting copy. Beach should contain “Beach again”. The other single-line notes should have only the suffix “ at low tide” added. Blank and the type definition must stay byte-identical. The only new files should be `lagoon.md` and, on iPad, `harbor.md`.

## Draft save recovery · R05, V33

For [incoming links](../UITests/IncomingLinkRecoveryTests.swift), use a disposable vault labeled Getting Started. Add a root file named `tolaria-editor.md` containing the heading `# Editor`. Open the link during a failed draft save. Verify that Retry opens the requested note after saving and that choosing another destination cancels the link. Relaunch and check both original edits.

On iPhone, [switch panes with Command-2](../UITests/PaneShortcutTests.swift) during an interrupted save. The draft stays visible with inline Retry. A second Command-2 should save and leave the editor. On both devices, [rehearse a restart](../UITests/UpdateRecoveryTests.swift) from Settings. The sheet must report the failed save, keep the draft editable and leave the destination unopened.

## Editor keyboard shortcuts · L30

Run [EditorHardwareShortcutTests](../UITests/EditorHardwareShortcutTests.swift) on iPhone and iPad with the test runner environment variable `TOLARIA_HARDWARE_FIXTURE=1`. Seed a disposable Inbox with four single-line files, without trailing newlines. Use `Guide.md` containing “Sea grass”, `Tide.md` containing “Tide pools”, `Beach.md` containing “Beach” and `Coast.md` containing “Coast”. Keep all four rows visible on launch.

- On iPhone, run the first-tap test alone on a fresh launch. Tap Tide once as soon as its row is hittable. Verify “Tide pools” in the editor and use Back to return to Inbox. Record any return to the list before sending a key or tapping Back.

- With the caret in Guide, type “, ink”. Shift-Command-I twice should show and hide Properties. On iPad the column returns to the list. On iPhone the sheet closes.
- In Tide, tap Done and repeat the shortcut twice. Also try one Escape while Properties is visible. XCTest can drop Escape on iOS 18.6. For an independent check, use AXe on the disposable simulator with `key-combo --modifiers 227,225 --key 12`, then `key 41`, each with the simulator UDID. Check the visibility of `inspector.close` after each key.
- Open Properties in Tide via the toolbar. Add a property, enter “region”, press Shift-Command-I and type “s”. The name should be “regions”. Cancel, then verify the shortcut closes the overview. Repeat with Type or Folder expanded. A plain expanded row should still let the overview close.
- Select Coast and use Command-I, then Undo. Command-Comma while editing Beach should open Settings. After dismissing Settings, verify the typed comma still appears exactly once.

Compare the four saved files with the originals. Guide should contain “Sea grass, ink” and Beach should contain “Beach, Italy”. Coast and Tide should be byte-identical to their originals.


### Shift-Command-I during a slow save

For `testPropertiesShortcutDuringDoneSave`, also enable `TOLARIA_HARDWARE_SAVE_FIXTURE=1` in the test runner. Seed a fresh, visible `Reef.md` containing “Coral” with no trailing newline. Only this test holds the typing timer and delays writing Reef by six seconds in a simulator Debug build. Type “ reef”, tap Done and press Shift-Command-I while the filename button is disabled. Expect Properties once the save finishes. After closing and relaunching, verify the only change to Reef is the suffix. Repeat manually with two presses while saving, a failed save and navigation to a different note. None should open Properties.

The command waits only for the save initiated by Done. Two presses while it is pending cancel one another without cancelling the save. Verify rapid open, close and reopen during compact sheet dismissal separately. The existing modal guard may still reject an immediate reopen. Test the original Guide and unchanged Tide cases with a physical keyboard as well as XCTest.
