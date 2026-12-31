# Performance Regression Harness

Tolaria's core performance gate measures milestones a user can perceive in an isolated
Chromium session. It uses deterministic in-memory vault fixtures, one discarded warmup,
five measured samples, median budgets, and p90 diagnostics. The gate never reads or
modifies a real vault.

## Instrumentation audit

| Flow | Existing signal | Automated guard |
|---|---|---|
| Renderer startup | `startupPerformance` phases plus native `record_startup_milestone` traces | User Timing marks for React shell, active-vault usability, and app interactivity |
| Note open | `noteOpen` and editor block resolve/apply traces | Small and 130 KB note scenarios measure visible editor, first/full content, edit frame, and trace durations |
| Typing with folded headings | None | A 1,500-paragraph note with two folded sections measures the time from an inserted character to the end of the frame that paints it |
| Note-list navigation | DEV-only keyboard-move trace | A 2,000-row Virtuoso fixture scrolls near the end and waits through the rendered paint |
| Native process startup | `TOLARIA_STARTUP_TRACE=1` native trace | Release/native diagnostic tier; excluded from the per-commit browser gate because host startup varies materially |
| Create-note focus and search | Local timing helpers and focused behavioral tests | Not yet budgeted: their mock/native boundaries dominate browser timing, so a threshold would currently protect test plumbing rather than user latency |

The benchmark opts existing DEV-only note/editor trace logging into the production build
only for pages that set `__TOLARIA_PERFORMANCE_HARNESS__`. Ordinary production sessions
do not emit these logs.

## Commands

```bash
pnpm perf:test
pnpm perf
pnpm perf:editor
pnpm perf:update
```

`pnpm perf` builds the production renderer, starts an isolated preview server, and runs
all scenarios. `pnpm perf:editor` is the faster compatibility subset for small and large
note opens. A machine-readable report is written to
`test-results/performance-summary.json`.

CircleCI runs `pnpm perf:ci` in the dedicated `performance-regression` job. Keeping this
separate from the curated Playwright smoke lane prevents a noisy performance rerun from
blocking functional smoke sharding or consuming its five-minute budget. That job is opt-in
(`run_performance_gate`, default false) because its budgets come from Apple Silicon; the
required desktop typing and scrolling check is the Linux render latency gate below.

## Budgets and baseline changes

`.editor-performance-thresholds.json` stores the observed median, p90 diagnostic, and
maximum median for every metric. Normal runs fail closed if a scenario, budget, or
measurement is missing. A budget is initially the slower of 35% or 25 ms above the
median; edit-frame budgets keep a 16 ms floor. This tolerance absorbs ordinary scheduler
and renderer jitter while still catching regressions large enough to affect interaction.

`pnpm perf:update` records a new baseline but only tightens existing maxima. Do not run it
to make an unexplained failure pass. A reviewer may explicitly change a maximum only
when the measured milestone or representative fixture intentionally changes; document
that semantic rebaseline in the commit.

Review p90 alongside the median. Repeated p90 growth without a median failure is a signal
to investigate variance and tighten the scenario before raising or adding a budget.

## Adding a scenario

1. Add deterministic fixture generation and a scripted user interaction to
   `scripts/editor-performance-benchmark.mjs`.
2. Measure the first point where the result is visible or interactive, not merely when
   an internal function returns.
3. Add the scenario's metric names and concise labels.
4. Cover new aggregation, planning, or threshold behavior in
   `scripts/editor-performance-harness.test.mjs`.
5. Run at least one warmup and five measured samples, then intentionally add the initial
   threshold with `pnpm perf:update`.
6. Verify the normal `pnpm perf` command passes without changing the threshold file.

## Linux render latency gate (TOL-512)

The Chromium checks above cannot see WebKitGTK paint cost, which grows with the window area
when the Linux start safeguards from ADR 0141 make WebKitGTK paint on the CPU. Three user
reports of typing and scroll lag (TOL-499, TOL-511, and a Kubuntu report in Discord) passed
every required check for that reason. `scripts/linux-render-perf.mjs` closes the gap
(ADR 0326):

- It builds the real Linux desktop app (`pnpm tauri build --debug --no-bundle`: production
  renderer, debug Rust) and starts it under Xvfb through `tauri-driver` with
  `WEBKIT_DISABLE_DMABUF_RENDERER=1` and `WEBKIT_DISABLE_COMPOSITING_MODE=1`, the production
  AppImage values, on a throwaway copy of `demo-vault-v2` plus a short typing note, a
  120-section note, two 10-section notes of 1,000 and 2,500 blocks and 1,200 list notes.
- Typing: real X11 key presses (xdotool) into the short note in the rich editor. Each sample
  is the time from the `keydown` event to the second animation frame after it, one key at a
  time, so every keystroke is painted before the next one (the GitHub #1375 method). 8 warmup
  keys are discarded and 49 are measured. Measured at 1920×1080 and at 1000×700 (the app grows
  that window to its three-pane minimum of 1030×700; the report shows the real size).
- Long code blocks and a long note (TOL-537, TOL-541): five generated notes with one fenced
  block (710 lines as `pine`, with no language and as `text`, plus 100 and 1,500 lines of
  `pine`) and the 120-section note, typed like the short note at 1920×1080. See "Typing next
  to long code blocks and in a long note" below for the thresholds. Opening a code-block note
  records `openStallMs`, the longest gap between animation frames while it opens, with a
  500 ms budget. It is one sample per open, too noisy to compare with `main`, so
  `"compareToMain": false` leaves it to that budget alone.
- Folded long notes (TOL-689): the `folded` check types the 1,000-block note and the
  separate `folded-2500` check types the 2,500-block note
  with nothing folded, then with 3 of their 10 sections folded through the side-menu caret.
  See "Typing in a long note with folded headings" below.
- Scrolling at 1920×1080: 40 wheel ticks down and 40 up over the long note and over the note
  list. Each sample is an animation-frame interval in which the view scrolled.
- The gate fails when an enforced budget is missed, or when a median rises versus `main` by
  more than both 25% and 8 ms. The `main` side is the newest recorded build of a commit
  already on `main`, started in the same run and alternated launch by launch with the
  candidate, so a busy or different machine slows both alike. The build that starts first
  flips with every launch and every attempt, because on a busy host the second app of a pair
  can run slower, and that must not always be the candidate. The gate measures a private
  stripped copy of the candidate, stripped like the stored `main` builds, so another worktree
  that rebuilds into a shared `CARGO_TARGET_DIR` cannot swap it mid-run. A scenario that fails is
  measured up to three times. Fold comparisons keep a complete pair as described below.
  Other cases keep the fastest attempt of each metric (a
  code-block case has two: typing and the note-open stall, ADR 0331). Noise only slows a
  run down, while a real regression is slow in every attempt. The budgets read those fastest
  attempts. The rise versus `main` compares the two builds of the same attempt, which ran back
  to back under the same load, and blocks only when the candidate rose in every attempt that
  measured both; the report then shows the mildest attempt. Comparing the fastest candidate
  attempt with the fastest `main` attempt paired numbers from different minutes: on a runner
  at load 16 one quiet `main` launch made a test-only change look twice as slow (TOL-575,
  2026-12-15), while the same builds measured 35 ms against 32 ms back to back.
- If the stored `main` build cannot be launched or measured (it no longer starts on an
  updated host image, or the candidate's script needs a test id the old build lacks), its
  numbers are dropped, the report says "Main baseline: could not be measured (…)", and that
  run checks the budgets alone. A passing run then records the candidate, which becomes the
  next baseline, so an unusable old build never locks the gate. A candidate that cannot be
  launched still fails.
- Budgets live in `.linux-render-perf-budgets.json`: typing median 50 ms (report-only until
  TOL-511 brings current `main` under it, then `"absoluteGate": "enforced"`), scroll frame
  median 50 ms and p90 150 ms (enforced). Do not raise a budget to make `main` pass.

```bash
pnpm perf:linux                 # build, measure and compare (Linux, needs xvfb, dbus, xdotool,
                                # webkit2gtk-driver, desktop-file-utils, xdg-utils and
                                # `cargo install tauri-driver --locked`)
node --experimental-strip-types scripts/linux-render-perf.mjs --binary <app> --diagnostics   # adds HiDPI and the override
pnpm perf:linux:test            # unit tests for statistics, budgets and baseline selection
```

The app's deep-link setup runs `update-desktop-database` and `xdg-mime` at startup and panics
without them, so the gate checks for both before it launches anything. Its single-instance
setup also panics when there is no D-Bus session bus (CircleCI machines have none), so every
launch gets a private `dbus-daemon` of its own, never the host user's bus. When a launch still
fails, the error ends with the last lines the app and `tauri-driver` wrote.

Notes are opened through quick open (Ctrl+P). Return there creates a new empty note when the
search has no match yet (the likely cause of the CircleCI editor timeout: the debug build had not yet
indexed the fixture vault), so the gate presses Return only once the typed title is the selected
result (retrying quick open up to three times). When a measurement still fails, the error says
what the window showed (dialogs, editor text, page text) and `<build>-<launch>-failed.png`
lands in `test-results/linux-render-perf/`, which CircleCI keeps as an artifact even when the
step fails.

Where it runs, with no manual parameter:

- CircleCI `validation/linux-render-perf` on an `ubuntu-2404` machine for every branch. A
  passing run saves its stripped app build in the `linux-render-perf-builds-v1-<branch>-<sha>`
  cache; later runs restore the newest `main` entry and measure it next to the candidate.
- The pre-push hook on any Linux machine (the desktop runner), when the push changes
  something the desktop app renders since its merge base with `origin/main` (`src/`,
  `src-tauri/`, `public/`, build config, `package.json`, the lockfile, `demo-vault-v2/`, the
  gate scripts, budgets or the hook; `--changed-since origin/main`). Web (`apps/web`),
  mobile-only and docs pushes skip it, as the CircleCI job does with `skip_unless_changed`.
  Builds of passing runs are kept
  in `~/.cache/tolaria/linux-render-perf` (`TOLARIA_LINUX_RENDER_PERF_DIR`) and become the
  baseline once their commit is on `origin/main`. Until the first such build exists on a
  machine, the hook checks budgets only and says so in its report.

`test-results/linux-render-perf/` holds `report.md`, `report.json` and one screenshot per
launch. The report lists host facts (CPU, cores, WebKitGTK version, load, Xvfb, GPU,
Wayland). `--diagnostics` adds the 2,500-block fold comparison and two extra display configurations: 1920×1080 at HiDPI scale 2
(`GDK_SCALE=2` on a 3840×2160 Xvfb screen) and the accelerated override
(`WEBKIT_DISABLE_*=0`). On a host with no GPU the override falls back to Mesa software GL and
is slower than CPU paint, so only a real Linux device can show the GPU path is faster.

What Xvfb cannot prove: a real Wayland GPU session, the TOL-293 start crash, and fractional
scaling. Check those on a Linux device.

### Typing next to long code blocks and in a long note (TOL-537, TOL-541)

A Discord report (vendec, 2026-12-08) measured 35 ms per key in a normal note but about
713 ms next to one 710-line `pine` code block (about 34 KB), and about 5.3 s with no language
or `text`. TOL-537 fixed it and added code-block cases to the `large` launch; TOL-541 made them
a permanent gate with measured thresholds (ADR 0331). After the scroll checks of `large`
(1920×1080, CPU paint), the gate opens generated notes one after the other and types the same
49 measured keys in each (key-to-second-frame, one key at a time), always outside any code block:

| Scenario | Note |
| --- | --- |
| `typing-1920x1080` | the short typing note: the reference for the ratio rule |
| `typing-code-pine-710-1920x1080` | one 710-line `pine` block, typed in the heading above it |
| `typing-code-none-710-1920x1080` | the same block with no language |
| `typing-code-text-710-1920x1080` | the same block as `text` |
| `typing-code-pine-100-1920x1080` | a 100-line `pine` block |
| `typing-code-pine-1500-1920x1080` | a 1,500-line `pine` block |
| `typing-long-note-1920x1080` | the 120-section note, typed at the end of the first paragraph (last in the launch, so its edit cannot change the scroll checks) |

Every typing row reports p50 (the median column), p90 and p95 of key-to-second-frame time and
the long tasks while the measured keys were typed. WebKitGTK has no Long Tasks API, so the
typing probe counts them from the three callbacks it already needs for each measured key:
`keydown` to its handler (the key waited in the queue), the handler to the first frame (the
editor's work for the key) and the first to the second frame (the paint). A gap over 50 ms is
one main-thread task over 50 ms (the threshold `pnpm perf` and `pnpm bench:web` use with
Chromium's `longtask` entries). The probe starts no timer and adds nothing else that runs while
keys are typed, and installing it for the next note removes the previous note's listeners, so
the measurement cannot slow the keys it measures (TOL-541). Work outside a measured key's three
gaps is not counted. The
count is gated on the three 710-line cases (`maxLongTasks`) and reported for every other case;
`report.json` also has `longTasks.maxMs` and `longTasks.totalMs`. A typing key that takes
about 1 s has at least one gap over 50 ms and often two, so the build with the TOL-537 fix
reverted counts 84–89 for 49 keys.
Each code-block case also reports `openStallMs`, the longest frame gap while the note opened.

Each 710-line code-block case fails the gate when:

- its p50 (`maxMedianMs`), its p95 (`maxP95Ms`) or its long-task count (`maxLongTasks`)
  passes its threshold (a missing count fails);
- its p50 is more than 2 times the `typing-1920x1080` p50 of the same run
  (`relativeToScenario` and `maxRatio`; a missing number always fails). Host load slows both
  notes alike, so this rule holds on a busy or slower machine;
- its p50 rises versus the newest `main` build, as for every other scenario;
- opening the note stalls the UI longer than `openStallMs.maxMedianMs`.

The 100- and 1,500-line blocks and the 120-section note are measured and reported with the
same numbers but are report-only, never compared with `main`: TOL-552 sets their thresholds.

Run it locally (Linux with the gate's tools, see above):

```bash
pnpm perf:linux:typing          # build, then measure only the large launch (about 2 minutes)
node --experimental-strip-types scripts/linux-render-perf.mjs --binary <app> --launch large --out-dir <dir>
```

Read `report.md`: one row per scenario and metric, then one line per finding. `FAIL` blocks,
`report-only` does not. "is over the 100 ms budget" is a threshold, "has 41 long tasks over
50 ms, over the budget of 40" is the long-task threshold, "is over 2x the
typing-1920x1080 median" is the ratio rule and "rose versus main" is the paired comparison.
A build that brings the lag back takes about 20 minutes to fail, because each failing launch
is measured three times and the 1,500-line block costs seconds per key.

Current thresholds (2026-12-10): p50 100 ms for the three 710-line cases, the TOL-537 value;
p95 260 ms (`pine` 710), 270 ms (no language 710) and 220 ms (`text` 710); 40 long tasks for
each of the three; the 2× ratio to `typing-1920x1080`; the TOL-537
open-stall budget of 500 ms on the three 710-line cases (the 100- and 1,500-line cases report
their open stall without a budget: the single sample spread 142–593 ms over repeats and did not
separate the build before the fix from the build after it).

They come from two sets of 10 repeats of `--launch large` on the same host. The rule is: the
slowest repeat plus the gap between the slowest and the median repeat, rounded up to 10 ms.
The first set (build of the first TOL-537 fix, later reverted) ran at a load average of up to 16
on 8 vCPUs; its slowest repeat exceeded the median one by up to 70% (p50) and 153% (p95), and
the rule gave the p95 values above and at most 98.5 ms for p50. The second set (build of the
relanded TOL-537 fix, the code on `main`) ran at a load average of 3–8; every repeat is far
below the thresholds (slowest p50 49 ms, slowest p95 76 ms), and the rule on that quiet set
alone would give p50 50–80 ms and p95 70–110 ms. The thresholds keep the loaded-host margin,
because this gate also runs on the shared agent box, where the first set shows load alone
more than doubles p95. They still fail the build before the fix by a wide margin. The 100- and 1,500-line
cases' numbers in the table below are kept for TOL-552.

The long-task threshold of 40 comes from 10 repeats of `--launch large` with the current
count (callback gaps, no timer in the page; 2026-12-11) on the build of `main` with the TOL-537
fix, at a load average of 11.6–22.3 on 8 vCPUs. The 710-line cases counted:

| Case | Long tasks per repeat | Slowest | p50 over the repeats | p95 over the repeats |
| --- | --- | --- | --- | --- |
| `pine-710` | 7, 6, 4, 4, 2, 3, 2, 1, 1, 0 | 7 | 28–50 ms | 48.4–117.2 ms |
| `none-710` | 10, 9, 4, 3, 4, 6, 6, 1, 1, 1 | 10 | 29–53 ms | 45.8–126.6 ms |
| `text-710` | 14, 3, 6, 5, 3, 6, 33, 0, 3, 0 | 33 | 27–79 ms | 51.2–169.2 ms |

The rule of the other thresholds (slowest plus the gap to the median repeat) gives 62 for
`text`, which lets the broken build's count come close, so it is not used. 40 is 7 above the
slowest repeat (the one `text` repeat whose p50 was 79 ms on a load spike) and 30 above every
other repeat, and stays far below the 84–89 of the build with the fix reverted, measured with
the same count on the same host (it also fails every p50, p95, ratio and rise rule). The
same 10 repeats stay under every p50 and p95 threshold above. An earlier count, a 10 ms timer
heartbeat in the page, was replaced because it added work to every typed key (ADR 0331).

| Case (`typing-code-…-1920x1080`) | Relanded fix: p50 over 10 repeats (median – slowest) | Relanded fix: p95 (median – slowest) | First fix, loaded host: p50 / p95 slowest | Before the fix, p50 / p95 |
| --- | --- | --- | --- | --- |
| `pine-710` | 23–39 ms (32 – 39) | 35–54.6 ms (44.6 – 54.6) | 66 / 174.2 ms | 661–670 / 697–711 ms |
| `none-710` | 22–39 ms (30.5 – 39) | 36.8–67.4 ms (45.3 – 67.4) | 65 / 171.4 ms | 660–662 / 690–709 ms |
| `text-710` | 22–37 ms (26.5 – 37) | 35.2–76 ms (48.8 – 76) | 58 / 150.8 ms | 659–664 / 707–720 ms |
| `pine-100` | 20–49 ms (22.5 – 49) | 34.8–69.6 ms (42.2 – 69.6) | 61 / 159.4 ms | 73–77 / 89–96 ms |
| `pine-1500` | 22–39 ms (27.5 – 39) | 37.2–59.8 ms (46.2 – 59.8) | 70 / 168.2 ms | 2,578–2,627 / 2,752–2,804 ms |

The normal note (`typing-1920x1080`) measured 51–66 ms p50 over the second set, and the
120-section note 29–44 ms p50 / 50.6–68 ms p95; neither is gated on an absolute number.
Measured on agent-claude (AMD EPYC-Genoa, 8 vCPUs, WebKitGTK 2.52.6, Xvfb, CPU paint): the
build of the last TOL-537 fix commit and, before it, the build of the commit before the first
TOL-537 fix, alternating the start order (before, after, after, before). The 100-line block
was already near the normal note before the fix, so its thresholds guard against a new
regression rather than the TOL-537 one (the rise versus `main` still catches the 73–77 ms it
had); the 710- and 1,500-line cases fail both thresholds and the ratio before the fix. This
host does not reproduce the vendec gap between `pine` and no language (all three 710-line
cases took about 660 ms per key before the fix), and Xvfb cannot prove a real Wayland GPU
session or the vendec CachyOS hardware.

On CircleCI (Intel Xeon Platinum 8375C, 4 vCPUs, WebKitGTK 2.52.6), the `main` job of the
last TOL-537 fix commit measured the three 710-line cases at 16–19 ms p50 next to 763–789 ms
for the build before the fix, and the normal note at 53 ms, so the thresholds hold there with a
wide margin. That job still failed: its single-sample open stall rose versus `main` in all three
attempts because a re-measured scenario was kept only when every metric was faster. The retry
rule now keeps the fastest attempt of each metric (ADR 0331).

Changing a threshold: run `--launch large` at least 10 times on one commit and one host, take
the slowest p50 and p95 of each case, and set the threshold above it with a margin you justify
from the spread of the repeats. The commit that changes `.linux-render-perf-budgets.json` must
carry those numbers in its message (each repeat's p50 and p95, the host and the commit). A
threshold never changes without measured numbers, and never rises just to make `main` pass.

### Typing in a long note with folded headings (TOL-689)

GitHub issue 1424 measured typing in a long note slowing down with every folded heading:
199 ms per key at 1,000 blocks and 754 ms at 2,500 in a macOS WKWebView, against 7 and 13 ms
with nothing folded. The folded sections were hidden by one generated selector per hidden
block, and every restyle of the note matched each block against all of them. ADR 0360 hides
them with editor decorations and one rule instead. ADR 0361 adds two comparisons at 1920×1080 with CPU painting. The routine gate runs
`folded` at 1,000 blocks. Run `folded-2500` separately to check the larger note.

| Scenario | Note |
| --- | --- |
| `typing-fold-open-1000-1920x1080` | 10 sections, 1,000 blocks, nothing folded: the reference for the ratio rule (report-only) |
| `typing-fold-folded-1000-1920x1080` | the same note with sections 2, 5 and 8 folded |
| `typing-fold-open-2500-1920x1080` | 10 sections, 2,500 blocks, nothing folded (report-only) |
| `typing-fold-folded-2500-1920x1080` | the same note with sections 2, 5 and 8 folded |

Each state starts in a fresh app with a fresh copy of the same vault. This keeps the
57 keystrokes, undo history and save activity of the open run out of the folded run.
Retries repeat both states as a pair.

Keys go at the end of the last paragraph of section 10, which is never folded, one at a time
as in the other typing cases. The folds are made the way a user makes them: hover the heading,
click the caret in the side menu. Each folded case fails the gate when its p50 or p95 passes
its threshold, when its p50 is more than 1.5 times the p50 of the same note unfolded in the
same attempt (`relativeToScenario`, `maxRatio`), or when it rises versus `main`. The unfolded
cases are report-only and never compared with `main`. Long tasks are only reported: every key
in a 2,500-block note takes over 100 ms, folded or not.

```bash
node --experimental-strip-types scripts/linux-render-perf.mjs --binary <app> --launch folded --out-dir <dir>
node --experimental-strip-types scripts/linux-render-perf.mjs --binary <app> --launch folded-2500 --out-dir <stress-dir>
```

Current thresholds (2026-12-31): p50 100 ms and p95 130 ms at 1,000 blocks, p50 210 ms and
p95 230 ms at 2,500 blocks, and the 1.5× ratio for both. They come from 13 repeats of
the original combined launch on the build of the fix (agent-claude: AMD EPYC-Genoa, 8 vCPUs, WebKitGTK
2.52.6, Xvfb, CPU paint), 10 on an idle host and 3 with 7 busy cores (load average up to 8.6),
with the rule of the code-block thresholds: the slowest repeat plus the gap between the
slowest and the median repeat, rounded up to 10 ms. The ratio's slowest repeat was 1.23 at
1,000 blocks and 1.13 at 2,500; 1.5 keeps a margin and still fails the build before the fix
(7× and 40×). Load barely moved these cases: the app is bound to one thread.

p50 / p95 in ms per key:

| Run | Load | Open 1,000 | Folded 1,000 | Open 2,500 | Folded 2,500 |
| --- | --- | --- | --- | --- | --- |
| 1 | 1.7 | 84 / 96 | 87 / 103 | 172 / 186.6 | 185 / 204 |
| 2 | 1.9 | 79 / 92 | 88 / 102.6 | 4,213 / 8,859.6 | 3,934 / 8,087.6 |
| 3 | 1.1 | 78 / 94.6 | 90 / 106 | 176 / 194 | 182 / 200.2 |
| 4 | 1.1 | 70 / 86.2 | 86 / 102.6 | 174 / 192.2 | 190 / 210.6 |
| 5 | 1.4 | 78 / 93.6 | 89 / 103 | 172 / 187.6 | 194 / 207.6 |
| 6 | 0.9 | 80 / 94.2 | 89 / 105.4 | 173 / 188.6 | 190 / 212 |
| 7 | 1.0 | 79 / 94.6 | 91 / 102.6 | 3,688 / 9,670.4 | 183 / 201.6 |
| 8 | 1.1 | 75 / 91.2 | 78 / 98.2 | 3,994 / 8,671 | 177 / 212.2 |
| 9 | 1.1 | 77 / 95.6 | 94 / 103.2 | 169 / 189 | 174 / 198 |
| 10 | 1.1 | 70 / 92 | 82 / 102.2 | 3,855 / 9,617.4 | 183 / 212.6 |
| 11 (7 busy cores) | 1.1 | 76 / 90.8 | 77 / 105.8 | 168 / 191.4 | 171 / 187.6 |
| 12 (7 busy cores) | 6.9 | 76 / 112.6 | 82 / 97.6 | 3,751 / 8,254.4 | 174 / 200 |
| 13 (7 busy cores) | 8.6 | 77 / 89.8 | 82 / 114.2 | 165 / 195.4 | 176 / 194 |
| Before the fix (`main`) | 1.0 | 69 / 84.2 | 489 / 557.6 | 168 / 197.6 | 6,727 / 6,908.4 |
| Only the stylesheet rewrite fixed | 0.6 | 64 / 85.6 | 89 / 98.6 | 169 / 185.2 | 4,653 / 10,107 |

The 4-second rows are a different, older stall: the 2,500-block note sometimes types at about
4 s per key with nothing folded, in a fresh app that never folded anything, on `main` too (1 of
5 runs of the unfolded case alone on the build before the fix, 1 of 4 on the build of the fix).
It hit the unfolded case in 5 of 13 repeats and the folded case once (run 2, where both were
slow), and it ends when the note is opened again. The thresholds leave those runs out. The gate
copes with it: a stalled unfolded case only lowers the ratio, and a folded case that stalls is
measured up to three times. The cause of the stall is still unknown.

Keep both measurements from one attempt. Prefer an attempt that clears the sample count,
median, p95 and ratio checks together. Break ties with the lower folded median.
For example, a 72 ms median with a 171 ms p95 fails the 1,000-block check even if its
median beats a passing retry. If every attempt fails a check, the gate still fails.
The JSON report includes the individual attempt pairs for diagnosing these failures.
The comparison with the cached main build still uses the original back-to-back pairs.

The combined launch timed out in CircleCI after three attempts. Each attempt also
ran the 2,500-block case on the cached build, where one folded key took several
seconds. Keeping that pair in a separate diagnostic launch bounds the routine
workload to one open and one folded pass at 1,000 blocks per build and attempt.
Both sizes retain the same thresholds when run.

## Big-vault web bench (TOL-225)

`pnpm bench:web` (after `pnpm build:web`) measures the web app against a generated
6,000-note vault: `apps/server/scripts/seed-test-remote.ts` writes 5,996 filler notes plus
its four hand-written notes into a throwaway git remote under the system temp directory,
a Tolaria server serves it on loopback, and one headless Chromium session drives the static
bundle. It never reads a real vault. CircleCI runs it in the single-container `web-bench`
job, in parallel with `web-gates`; the job fails when any measurement is over its budget.
Every run prints the table in the job log and stores `big-vault.json` and `big-vault.md`
as the `web-bench` artifact (`test-results/web-bench/` locally).

The run, in order: a cold open with no cache, three warm opens from the IndexedDB snapshot
the cold open wrote (TOL-173), five seconds for the background reload, a note opened from
the list, 44 keystrokes typed into it, and a global search for a token that matches one note.
Each budget is a single sample except warm open (median of three) and typing (median and p95).

The cached-mobile startup measurement uses a 390 × 844 CSS-pixel Chromium viewport. It
waits for the full entry snapshot and the service worker's shell precache to finish before
applying the same Fast 4G profile as `apps/web/tests/cache-startup.spec.ts`: 4 Mbit/s down,
3 Mbit/s up, and 20 ms latency. This measures a returning visit with both caches ready.
The test also checks that the first visible row title exists in the cached entry snapshot.

To repeat only the cached startup measurement against a read-only local clone of the
dedicated staging vault (without attaching its note content):

```bash
TOLARIA_BENCH_VAULT_PATH=/path/to/staging-clone \
TOLARIA_BENCH_STARTUP_ONLY=1 \
pnpm exec playwright test --config apps/web/playwright.bench.config.ts --trace off
```

Use `TOLARIA_BENCH_PROOF_DIR=/path/to/proof` with the generated fixture to save its
screenshot and individual warm timings. Do not attach screenshots or traces from a staging
vault that contains curated or personal note content.

| Metric | What is measured | Budget |
|---|---|---|
| Cold open | `tolaria:note_list_painted` mark, empty cache | 2,500 ms |
| Cold open: longest task | Longest `longtask` from navigation until the snapshot is cached | 600 ms |
| Warm open | `tolaria:note_list_painted` mark from the cache, median of 3 | 1,000 ms |
| Warm open: longest task | Longest `longtask` of the last warm open and its background reload | 400 ms |
| Warm open: total blocking time | Sum of `longtask` time over 50 ms in the same window | 600 ms |
| Note open | Click on a list row to the note body visible in the editor | 2,000 ms |
| Typing, median / p95 | `keydown` to the task after the next animation frame | 50 / 100 ms |
| Typing: longest task | Longest `longtask` while typing | 200 ms |
| Search | Query entered to the matching result row visible, 300 ms debounce included | 1,500 ms |
| Memory | JS heap after a forced GC, warm, before opening a note | 80 MB |

Warm open keeps the 1 s cache-first paint budget of `apps/web/tests/cache-startup.spec.ts`.
The other budgets were calibrated on the 8-vCPU agent box (load average 4–9, with the whole
stack also pinned to two cores) and leave roughly 2.5–5× headroom over the slowest local run,
so CircleCI's 4-vCPU Docker `large` runners stay green without hiding a real regression:

| Metric | Local runs (10) |
|---|---|
| Cold open | 545–885 ms |
| Warm open | 267–469 ms |
| Warm open: longest task / blocking | 87–151 ms / 37–154 ms |
| Note open | 560–700 ms |
| Typing median / p95 | 9–13 ms / 17–20 ms |
| Search | 401–481 ms |
| Memory | 27 MB |

Budgets live in `apps/web/bigVaultBudgets.ts`. Change a budget only with a reason recorded
in the commit, and update this table with it.
