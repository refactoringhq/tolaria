# TOL-265 Release Record

## Implementation

- Added first-class external-link and wikilink interactions in the mobile rich editor: ordinary taps remain cursor placement, modifier-click opens a link, and stationary touch long-press opens native actions. Movement cancels the long-press and duplicate click/context-menu events are suppressed.
- External links support Open, Edit, Copy, and Share; editing uses a localized native sheet. Wikilinks support Open note, Change target, and Copy through the existing workspace resolver, preserving aliases, paths, and heading fragments.
- Link actions do not dispatch editor changes. `mobile_note_link_activated` records only the link kind under existing consent. The checked-in editor HTML was regenerated from source.
- No exceptions are used for this checkpoint. The expired artifact-only exception from the previous release record is not relied on; its generated artifact is explicitly scanned below.

## Validation

- Focused link bridge/model/native routing tests passed (13 targeted after the helper extraction). `mobile:lint`, `mobile:typecheck`, and full mobile suite passed: 470 files, 2,853 tests.
- Root `lint`, `tsc --noEmit`, full `test`, and `test:coverage` passed; frontend line coverage 89.84% (40,368/44,931). Rust tests passed; `cargo llvm-cov --manifest-path src-tauri/Cargo.toml --no-clean --fail-under-lines 85` passed at 86.01%.
- `pnpm l10n:translate` and `pnpm l10n:validate` passed for 21 catalogs / 1,561 keys. `be-Latn` retains the manually supplied equivalent translation because it is not a configured Lara target. `git diff --check` passed.
- Release configuration built successfully with `SENTRY_DISABLE_AUTO_UPLOAD=true` to disable the build-time Sentry upload (no org configured); app installed and operated on the existing iPhone 16 Pro and iPad simulators. XCTest passed 2 link interaction tests on each device. Release screenshots: `/tmp/tol265-iphone-release-final.png` and `/tmp/tol265-ipad-release-final.png`; XCTest menu/edit screenshots are exported under `/Volumes/Jupiter/PackageCache/tol265-uxctest/{iphone,ipad}-final4-attachments/`.
- Verified: plain link taps preserve editor cursor behavior; long-press menus appear for external links and wikilinks; external Edit opens the native sheet on iPhone. XCTest coverage and source tests verify action routing. No simulator was created.
- Not tested: physical iPad Cmd-click/Cmd-tap for both link types; selecting Open/Copy/Share and actual external browser, share sheet, clipboard, and wikilink destination actions in OS UI; active text-selection/typing accidental-open behavior; Android. These are listed for device review, not treated as passing.
- CodeScene: touched scorable files were reviewed before/after and are 10.0; starting project Hotspot/Average were 10.0 / 9.983628 against floors 10.0 / 9.98. Pre-commit safeguard passed (19 eligible files, 44 changed paths), and final `origin/main` change-set analysis passed (19 eligible files).
- Codacy local: final staged manifest contains 44 paths, including 19 code/test paths. Per-file SARIF scans included every changed/new code path, including generated editor HTML and the new XCTest. ESLint9, Lizard, Opengrep OSS, and Trivy completed with zero findings on all relevant targets; SwiftLint passed separately for the new Swift test; Biome passed with `npx biome check --formatter-enabled=false` (generated bundle size warning only). Initial Lizard findings were refactored and rescanned to zero. Existing-file dashboard baseline was zero on touched files except two pre-existing Lizard findings on `MobileWysiwygWikilinkBridgeModel.ts`; local result is now zero. Exact-SHA post-push dashboard analysis remains pending.
- Localization: translated and validated as above. PostHog: `mobile_note_link_activated` sends only link kind under consent; no URL/title/content. Refactoring: bridge/touch handler and link editing presentation split into focused helpers/components to satisfy Lizard and CodeScene. ADRs: none. Architecture and abstractions docs updated. Demo-vault dirt: none.
- Push, CircleCI, Codacy dashboard, and OTA receipt: pending. No OTA was started.

---

# TOL-317 Release Record

## Change

Reworked the mobile quick-open sheet with a single localized search field, recent searches and recently opened notes for an empty query, quiet no-results state, compact rows with gray type icons and bold query matches, keyboard selection, and immediate Return-to-top-result behavior. The sheet no longer repeats the action title or offers note creation. Search history is session-local and contains no note text in telemetry.

## Verification

- Focused quick-open helper tests: 13 passed.
- Mobile: `pnpm mobile:lint`, `pnpm mobile:typecheck`, `pnpm mobile:test`; 443 files and 2,717 tests passed.
- Root: `pnpm lint`, `tsc --noEmit`, `pnpm test`; 676 files passed (6,377 tests, 1 skipped), server 48 files / 1,033 tests passed, Pages/web-config/dev-mock checks passed.
- Coverage: frontend line coverage 89.72%; server line coverage 95.73%; Rust tests passed (1,189 unit + 5 integration tests); Rust line coverage 85.79% passed the 85% threshold.
- Localization: `pnpm l10n:translate` and `pnpm l10n:validate` passed for 21 catalogs / 1,369 English keys. `be-Latn` is not a configured Lara target; its new mobile strings were added manually, and its existing desktop search label was preserved.
- Biome: changed TypeScript and locale catalogs checked clean using the repo's existing two-space/single-quote/semicolon-free style. `MobileWorkspaceActionSheet.tsx` was checked with Biome formatting/assist disabled to avoid rewriting untouched code; Biome lint passed.
- Codacy local CLI: explicit per-file scans for all four changed code files; Trivy, ESLint, Lizard, and Opengrep completed with zero findings on each. The pre-edit `MobileQuickOpenSheet.tsx` had one ESLint hooks finding; it is now zero. Dashboard baseline for the four files was zero. Enabled dashboard roster: Biome and current ESLint9 (deprecated ESLint disabled), plus Lizard, Trivy, and Opengrep; Biome is covered by the repository Biome check.
- CodeScene: all four changed code/test files are 10.0 before/after; pre-commit safeguard and `origin/main` change-set review passed. Initial project Hotspot 10.0 / Average 9.982230364474246, above `.codescene-thresholds` (10.0 / 9.98).
- Demo vaults: no fixture changes.
- PostHog: existing `search_used` event already records quick-open use; no additional event was added because this redesign keeps the same search action. Search terms and note content are not sent.
- ADR/docs: none; this remains within the existing mobile quick-open flow and adds no native integration.

## Device QA Still Needed

The existing iPhone 16 Pro simulator is booted with Device Hub open, and Metro sessions are active in both the mobile-native-ui and mobile-ota-main worktrees. I did not take over the shared simulator or stop either Metro. Please verify on iPhone and iPad:

1. Empty query shows one Search field, Recent searches, and Recently opened notes without a duplicate sheet title.
2. Searching `randy shoup` shows the seeded result, bold matching snippet text, gray leading type icon, no tag chips or heavy separators, and a light selected row.
3. A query with no matches shows the quiet No results state.
4. Return opens the top result; iPad arrow keys move selection; clear and Cancel work; the sheet grows with results without flicker.
5. Repeat empty/query/no-results states at larger Dynamic Type and with Reduce Motion enabled; capture before/after screenshots for both device sizes and a short typing/open/cancel recording.

---

# TOL-315 Release Record

## Change

- Added native pressed feedback to note rows, sidebar/folder rows, relationship rows, and bulk-action controls.
- Memoized the note row and extracted sidebar composition into small internal components.
- Kept multi-selection stable across visible-note updates and syncs, with focused selection regression tests.
- Kept implementation-only sidebar composition modules out of the surface parity inventory; public surfaces remain checked against the inventory.

## Validation

- Targeted parity inventory regression: 2 tests passed; initial run reproduced 4 unregistered internal sidebar modules.
- `mobile:lint`, `mobile:typecheck`, and `mobile:test`: passed; 447 files / 2,729 tests.
- Biome check on all 16 changed TypeScript files: passed.
- Codacy local per-file scans on all 16 source/test files: Trivy, ESLint, Lizard, and Opengrep OSS completed with zero findings. Codacy Cloud dashboard baseline on `6957e835d`: 0 on every touched file except `MobileWorkspaceSidebarFolderTree.tsx` had 2 Lizard findings; local result is now 0 for that file. Enabled dashboard roster confirmed Biome and ESLint9 enabled, deprecated ESLint disabled, with Lizard and Trivy enabled.
- CodeScene: all 16 touched files scored 10.0 after changes; new files scored 10.0. Pre-commit safeguard and `origin/main` change-set review passed for all 16 files.
- Root lint/typecheck/test, coverage, Rust gates, Playwright smoke, CircleCI, and Codacy analysis on `fe9b657c7` passed. The exact-SHA dashboard issue list nevertheless exposed two Lizard findings on the folder-tree renderer (also present on baseline) and one Lizard finding on the bulk-action renderer; this follow-up extracts the JSX render paths to bring the dashboard-scored methods under the configured limit. Follow-up exact-SHA dashboard confirmation is pending.
- Localization: no UI copy changes. PostHog: no event needed because this change adds feedback/performance behavior to existing actions without introducing a new user action. ADRs/docs: none. Demo vaults: clean.

## Device QA Still Needed

- Record iPhone and iPad proof that each row type shows pressed feedback.
- Verify scrolling a 2,000+ note vault with the perf monitor and capture dropped-frame evidence.
- Verify multi-selection survives an actual background sync.

## Follow-up: dashboard Lizard findings

- Exact-SHA Codacy analysis of `fe9b657c7` reported `FolderTree` at 262 NLOC / CCN 25 and `BulkActionButtons` at 63 NLOC, although the local CLI had reported zero Lizard findings. The folder-tree root renderer and row-content/style/action helpers are now separated, and bulk actions are split into primary and secondary renderers. Local per-file Codacy scans for both refactored files now complete all configured analyzers with zero findings; CodeScene remains 10.0 for both files. New exact-SHA dashboard verification is pending.

---

# TOL-319 Release Record

## Change

- Active selections now derive their effective deep-link slug from the latest saved-vault catalog entry instead of keeping the alias captured when the vault was selected.
- The selected note, vault root, and Git selection are preserved; collision-safe slug generation continues to use the shared alias helper.
- Added a hook regression covering a selected Git-backed vault whose catalog slug changes while the selection override is active.

## Validation

- Focused catalog-selection and deep-link suites: 26 tests passed.
- `mobile:lint`, `mobile:typecheck`, and `mobile:test`: passed; 447 files / 2,730 tests.
- Biome lint/assist check on both changed TypeScript files passed (`biome check --formatter-enabled=false`; repo formatter defaults conflict with the established mobile formatting).
- Codacy local per-file scans: ESLint, Lizard, Opengrep OSS, and Trivy completed on both changed files with zero findings. Initial Lizard CCN 9 on the hook was refactored into `currentCatalogSelection`; rescans are clean. Dashboard baseline on main (`68e3244a3`) was zero issues on both paths; enabled roster includes Biome, ESLint9, Lizard, Opengrep, and Trivy; deprecated ESLint is disabled. Biome was checked separately.
- CodeScene before/after: both changed files 10.0. Project Hotspot 10.0 / Average 9.982230364474246, meeting `.codescene-thresholds` (10.0 / 9.98). Pre-commit safeguard and `origin/main` change-set safeguard passed.
- Localization: no UI copy changes. PostHog: no event needed; this is an internal correction to existing vault alias state, not a new user action. ADRs/docs: none. Demo vaults: clean.

## Device QA Still Needed

- On iPhone, reproduce restore A, select B, edit B's slug, copy a note link and open an incoming link with the new slug.
- Confirm the destination note opens while B's root, index, selected note, and Git connection remain intact, including a collision-safe slug case.

---

# TOL-75 Release Record — 33c6d8b60

## Change

- Removed the redundant clean-worktree scan immediately after `checkpointLocal` has verified a clean tree under the local-access lock. Sync uses the verified-clean integration path; standalone integration retains its own dirty-tree guard.
- Added a regression test that confirms integration applies remote file changes without a second Git walk after the verified checkpoint. Updated `docs/ABSTRACTIONS.md` with the checkpoint-lock invariant.
- This is a bounded Git-cost reduction. It does not claim measured device latency improvement or resolve the remaining large-pack/checkout costs.

## Validation

- TDD: regression failed before the verified-clean API existed, then passed. Focused Git suite: 4 files, 33 tests passed. Full mobile suite: 451 files, 2,741 tests passed; mobile lint and typecheck passed.
- `npx biome check` on the 3 touched code files passed. Explicit local Codacy per-file scans completed for all 3 paths; ESLint, Lizard, Opengrep OSS, and Trivy each returned 0 findings, and Biome passed separately. Codacy differential pre-push gate passed.
- Pre-commit used pnpm 10.33.0 and passed. Full normal pre-push passed: frontend lint/build, frontend coverage 89.72% lines, Rust tests and coverage 86.81% lines, 40 Playwright smoke tests, Codacy differential, and CodeScene thresholds.
- CodeScene: all 3 code files remained 10.0; pre-commit safeguard passed; final `origin/main` change-set review passed (3 code files, no issues). Project Hotspot 10.0 / Average 9.981977855021611, meeting 10.0 / 9.98 floors.
- Codacy Cloud: exact SHA `33c6d8b60f8393f1f20119bdedf92c9c7d95b207` analyzed with no analyzer problems. Dashboard roster is 37 tools / 21 enabled, including Biome, ESLint9, Lizard, Opengrep, and Trivy; deprecated ESLint remains disabled. Fully paginated main issue list: 972 total; 0 findings on the 3 touched code paths.
- CircleCI exact-SHA checks all green, including `mobile-ota-quality`, `frontend-coverage`, `playwright-smoke`, `frontend-lint-build`, `web-build`, `static-gates`, and `publish-mobile-alpha`. The OTA publish job succeeded; no separate update ID/receipt was captured.
- Native/device QA and device performance profiling were not run. Specifically unverified: 9,000-note sync timing/stall impact of this reduction, physical provider/iCloud delivery, iPad automatic-sync UI, and final signed-binary acceptance. No simulator or vault data was touched.
- Localization: no UI copy changes. PostHog: no event needed because this is an internal sync-cost correction to an existing action. Refactoring: `gitVault.ts` and `gitRemote.ts` integration path. ADRs: none. Docs: `docs/ABSTRACTIONS.md`. Demo-vault dirt: none.

---

# TOL-384 Release Record

## Change

- Separate GitHub clone into `pack-download`, `pack-index`, and `checkout-write` phases. When GitHub's completed “Compressing objects” report is followed by isomorphic-git's receive/index work, the UI advances to an indeterminate download phase instead of leaving a stale completed compression counter on screen.
- Wrap clone failures with stable phase and error codes; telemetry contains phase/code and duration without repository paths or credentials. Added regressions for phase transitions, stale-count suppression, and compression-complete followed by a download-phase failure.
- Localized the phase-specific error copy across all 21 supported catalogs.

## Validation

- Focused clone failure regression: 5 tests passed after the final test addition. Full mobile suite: 472 files / 2,865 tests passed before that test-only addition. Root tests: 800 files / 7,153 passed, 1 skipped; frontend line coverage 89.86%. Mobile lint/typecheck, root lint/typecheck, localization validation (21 catalogs / 1,565 keys), and Biome on all 12 changed code/test files passed.
- Rust tests and coverage passed before this final test-only addition: 1,254 tests plus 4 integration tests; line coverage 86.18% (gate >=85%). The full normal pre-push hook remains the final integrated gate.
- Local Codacy scans completed on each changed TypeScript path with ESLint9, Lizard, Opengrep OSS, and Trivy; zero findings. Biome passed separately. The prior dashboard baseline at `331ee000a65ca7afa9ffbfba6aa3f5c29de33900` had 945 repository findings, no analyzer problems, and zero findings on the touched paths except the existing 54-NLOC Lizard finding in `mobileVaultCatalogActions.ts`; the refactored local file scan is now clean. Exact pushed-SHA dashboard verification is pending.
- CodeScene file review: touched code files remain/improve to 10.0. Pre-commit safeguard and `origin/main` change-set analysis are required before commit/push and pending in this release record.
- Release configuration built successfully and launched on the existing iPhone and iPad simulators. iPhone Getting Started screenshot is attached to TOL-384 Resources. An iPad screenshot was not attached because the existing simulator contained a non-disposable vault with user content. Sentry auto-upload was disabled for the local build because no local organization was configured; CircleCI remains the authoritative release gate.
- Localization: updated all 21 catalogs; `l10n:translate` and `l10n:validate` passed. PostHog: clone success/failure telemetry uses safe phase/code/duration metadata. Refactoring: extracted clone phase, progress-label, safe failure, and telemetry helpers. ADRs/docs: none. Demo-vault dirt: none.

## Not Tested

- The reported large (about 4,000 files) GitHub clone was not exercised end-to-end on a physical iPhone or iPad; simulator UI interaction for the clone flow is unavailable in this environment.
- No forced pack-download, pack-index, or checkout-write failure was staged in the app, and no comparable large-vault recording was captured. The stable phase/error mapping is covered by automated tests only.
- iPad release launch was verified, but no iPad screenshot is attached because the pre-existing simulator vault displayed user content.
- Exact-SHA CircleCI and Codacy dashboard results remain pending until the change is pushed.

---

# TOL-364 Release Record

## Change

- Move the separator responsibility from individual note rows to the list's item-separator component, so every adjacent note row gets one theme-aware hairline and no row draws a duplicate bottom border.
- Cover standard and neighborhood lists; preserve each row's content, swipe actions, and accessibility behavior.
- Add a regression test that verifies list rows can suppress their own bottom border.

## Validation

- Mobile test suite after the final list refactor: `vitest run --config vitest.config.ts` from `apps/mobile` — 473 files and 2,879 tests passed.
- Root tests: 800 files, 7,158 passed and 1 skipped. Pre-push frontend coverage: 89.51% lines (gate >=72%). Server coverage: 96.09% lines (gate >=85%). Rust pre-push coverage: 1,255 unit tests plus 5 integration tests passed; line coverage 86.50% (gate >=85%).
- `eslint` on changed mobile files, `tsc -p apps/mobile/tsconfig.json`, `biome check` on all changed paths, `git diff --check`, and `node --experimental-strip-types scripts/check-color-system.ts` passed; color audit: 0 raw colors, 142/142 contrast checks passed.
- Local Codacy scans completed on each of the five changed TypeScript paths; ESLint9, Lizard, Opengrep OSS, and Trivy each completed with zero findings. Biome passed separately with `npx biome check`. Post-push dashboard analysis completed for exact SHA `acaca3124ef7bb56e010c292c78107ef7161dc9c`, analyzer problems: 0, and all 5 touched paths have 0 findings in the fully paginated repository issue list. The post-push roster includes ESLint9 (enabled), deprecated ESLint (disabled), and Biome (enabled; local check above); local relevant analyzer runs completed. Final manifest: `MobileNoteIcon.test.ts`, `MobileNoteListItems.tsx`, `MobileNoteListPanel.styles.ts`, `MobileNoteListScrollContent.internal.tsx`, and `MobileListRow.tsx` (all existing code/test files).
- CodeScene file review: all five touched files score 10.0. Pre-commit safeguard and `origin/main` change-set analysis passed (5 files checked; no issues). After push, project Hotspot was 10.0 and Average was 9.98506727923661, above floors of 10.0 and 9.98.
- The normal pre-push hook passed all gates: Codacy differential, lint, build, frontend coverage, Rust coverage, 40/40 Playwright smoke tests, and CodeScene thresholds. CircleCI for `acaca3124ef7bb56e010c292c78107ef7161dc9c` completed green, including release checks.
- Release configuration built successfully and was installed/launched on the existing Tolaria iPhone 16 Pro and Tolaria iPad Pro 13 simulators. Screenshots are attached to TOL-364 Resources. System volume had 9.6 GB free before the latest QA checks; build output was on `/Volumes/Jupiter/DerivedData/Tolaria-TOL364`.
- Localization: no UI copy changes. PostHog: no event needed because this is a visual separator correction with no new user action. Refactoring: separated list-separator and row-border responsibilities. ADRs/docs: none. Demo-vault dirt: none.

## Not Tested

- The disposable Interviews fixture vault could not be opened through the app UI in this environment, so the specific Charity→Ben and Ben→Camille rows, light mode, image/emoji/no-icon combinations, and post-organize state are not verified. Release screenshots show the running release build on each simulator but do not show that fixture matrix.
- Physical-device behavior and Android were not tested.
- The exact Interviews fixture rows, light mode, image/emoji/no-icon matrix, and post-organize state remain unverified in the simulator, and physical-device/Android checks were not run.

---

# TOL-356 Release Record

## Change

- Preserve Markdown `<br>` tag variants inside table cells as WebView line breaks while continuing to escape raw HTML elsewhere and inside inline/fenced code.
- Add regression coverage for `<br>`, `<br/>`, `<br />`, and `<BR>`, plus escaping and the source-preserving editor serialization path.
- Attach `TOL-356 rendered Markdown table proof`, a WebKit render of the actual converter output. This is not an in-app iOS screenshot.

## Validation

- TDD: the table-cell regression failed before the converter change and passes after it. Focused mobile test: 41 passed. Full mobile suite: 462 files / 2,782 tests passed.
- `mobile:lint`, `mobile:typecheck`, root `lint`, root TypeScript check, and root tests passed. Root coverage: 6,397 passed, 1 skipped; frontend line coverage 89.72%. Server tests: 48 files / 1,033 passed, 2 skipped; server line coverage 95.82%. Rust tests: 1,197 passed, 2 ignored; Rust line coverage 86.89% (gate >=85%). Curated Playwright smoke: 40/40 passed.
- Biome check on the changed TypeScript paths passed. `git diff --check` passed; demo-vault dirt check is clean.
- Local Codacy scans completed on all four changed code/test paths with ESLint, Lizard, Opengrep OSS, and Trivy; zero findings. Biome was checked separately. Exact-SHA dashboard analysis for `a3414a3400b25abc899702258154d3276144e251` completed with no analyzer problems and zero findings on the four paths.
- CodeScene final scores: all changed code files are 10.0. Pre-commit safeguard and `origin/main` change-set review passed. Project Hotspot 10.0; Average 9.982370033568255. All CircleCI validation jobs passed, including mobile OTA publication.
- Localization: no UI copy changes. PostHog: no event needed because this is a rendering correction to existing content. Refactoring: extracted list parsing/rendering and inline token restoration helpers. ADRs/docs: none. Demo vaults: clean.

## Not Tested

- Tolaria's native iOS WebView rendering was not verified; the attached WebKit image verifies converter output only.
- Native edit-and-save round-trip on iOS was not exercised. Source-preserving serializer regression coverage passed.
- GitHub signed release-artifact workflow's aarch64 job failed during Apple notarization with HTTP 403 because a required Apple developer agreement is missing or expired. CircleCI validation and alpha OTA publication both passed.

---

# TOL-359 Release Record

## TOL-359 Change

- Defer a Settings dismissal requested while a vault operation is busy; once it becomes idle, close both the vault manager and preferences so the modal does not remain presented after resolving a conflict.
- Present conflict review directly in the modal surface instead of nesting it in the Settings scroll view. Use an iOS page sheet with native swipe dismissal while retaining the Android modal fallback.
- Added XCUITest coverage for Keep mine, Keep theirs, Keep both followed by Close, Keep both followed by swipe-down, and Cancel followed by swipe-down. Dismissal assertions wait three seconds, verify Settings stays absent, and require the sidebar Settings control to remain hittable.

## TOL-359 Validation

- Focused release-build iPhone simulator tests passed on the existing Tolaria QA simulator: all three resolution choices closed Settings; Keep both swipe-down and Cancel swipe-down closed Settings; the app/list remained foregrounded and interactive after the settle period. The disposable sync-conflict fixture was restored; the original vault had zero files and configuration hashes changed.
- Root gates passed before the final native assertion refinement: `lint`, `tsc --noEmit`, `test` (6,397 passed, 1 skipped), `test:coverage` (89.72% lines), `cargo test`, and Rust coverage (85.70%). Mobile gates passed: lint, typecheck, and 2,798 tests across 465 files. The normal pre-push hook will rerun the complete suite for the final commit.
- SwiftLint: 0 findings. Biome check on `MobileSettingsSheet.tsx`: passed. Local Codacy per-file scans: TypeScript ESLint, Lizard, Opengrep OSS, and Trivy completed with 0 findings; Swift Lizard, Opengrep OSS, and Trivy completed with 0 findings, with SwiftLint separately at 0. CodeScene review: both touched code files 10.0; pre-commit safeguard and `origin/main` change-set gate passed.
- Localization: no UI copy changes. PostHog: no event needed; this fixes dismissal behavior in an existing settings flow. Refactoring: extracted modal, content, and dismissal hook. ADRs/docs: none. Demo-vault dirt: none.
- Pending at commit: final pre-push gates, CircleCI on the pushed SHA, exact-SHA Codacy dashboard analysis, and post-push CodeScene project scores.

## Not Tested — TOL-359

- A clean, continuous user-flow screen recording with reviewed keyframes could not be captured: the simulator host reported an existing recording session. XCUITest result screenshots and assertions verify the settled states, but they do not replace the requested continuous recording evidence.
- iPad and Android behavior, plus physical-device behavior, were not tested.

---

# TOL-403 Release Record

## Change

- Block automatic linked-folder synchronization while the workspace sync ledger is in either `failed` or `saveFailed`; the user can still explicitly retry from the existing sync UI.
- Add unit coverage for both failed states, the existing explicit block, and a healthy synced status. This prevents a failed local save from immediately retriggering background sync and repeatedly refreshing the visible workspace.

## Validation

- TDD regression: the focused linked-folder readiness tests pass; full mobile suite passed (474 files / 2,882 tests). Root pre-push gates passed: lint, TypeScript/Vite production build, frontend coverage (800 files; 7,158 passed / 1 skipped; 89.50% lines, gate >=72%), Rust coverage (1,255 unit tests and 5 integration tests passed; 2 ignored; 86.50% lines, gate >=85%), and curated Playwright smoke (40/40). Mobile typecheck passed.
- Rust's first test invocation through the worktree's symlinked `src-tauri/target` failed two updater tests because `current_exe()` rejects the symlinked path. Re-running `cargo test` and `cargo llvm-cov` with `CARGO_TARGET_DIR=/Volumes/Jupiter/Cache/tolaria-feedback-20261017/toolbar-130-native/rust-target-cache` passed.
- iOS Release configuration built successfully using the existing Tolaria-iPhone-16-Pro and Tolaria-iPad-Pro-13 simulators. Local Sentry source-map upload was disabled because this environment has no configured Sentry organization; the app was installed and launched on both devices. Screenshots: `/tmp/tol403-release-iphone.png` and `/tmp/tol403-release-ipad.png`.
- Local Codacy manifest: `biome.json` (existing config), `apps/mobile/src/workspace/git/useMobileVaults.ts` (existing code), `apps/mobile/src/workspace/workspaceSyncReadiness.ts` and `workspaceSyncReadiness.test.ts` (new code/test). ESLint, Lizard, Opengrep OSS, and Trivy completed with zero findings on all TypeScript paths; Trivy completed with zero findings on `biome.json`; Biome check passed on all four paths. Dashboard roster includes ESLint9, Biome, Lizard, Opengrep, and Trivy; deprecated ESLint is disabled. Exact SHA `cf278aed2d6b81a1465ce17614983a57b4de98da` is analyzed with no repository analyzer problems; fully paginated issue listing has zero findings on all four manifest paths.
- CodeScene starting project scores: Hotspot 10.00 / 10.00 threshold; Average 9.99 / 9.98 threshold. Touched code files review at 10.0. Pre-commit safeguard and `origin/main` change-set analysis passed (3 code files checked, no issues); pre-push remote thresholds passed after push (Hotspot 10.00, Average 9.98506727923661).
- Localization: no UI copy changes. PostHog: no event needed because this is background retry behavior in an existing sync flow, with no new user action. Refactoring: extracted the linked-folder sync readiness predicate. ADRs/docs: none. Demo-vault dirt: none.

## Not Tested

- The reported iPad flow of creating and opening a brand-new local-folder vault, its repeated flicker/save failure, and subsequent successful save were not reproducible in this simulator pass. The release app launched on iPhone and iPad using the pre-existing Getting Started vault; no local-folder fixture was created and no real vault was modified.
- Physical-device behavior and Android were not tested. Sentry source-map auto-upload was disabled only for the local simulator build; CI release upload behavior remains to be verified by CircleCI.
- CircleCI checks for `cf278aed2d6b81a1465ce17614983a57b4de98da` are pending; the local pre-push gate passed using its full local fallback because Chunk sidecars could not authenticate without a CircleCI token.
