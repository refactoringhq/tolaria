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
  120-section note and 1,200 list notes.
- Typing: real X11 key presses (xdotool) into the short note in the rich editor. Each sample
  is the time from the `keydown` event to the second animation frame after it, one key at a
  time, so every keystroke is painted before the next one (the GitHub #1375 method). 8 warmup
  keys are discarded and 49 are measured. Measured at 1920×1080 and at 1000×700 (the app grows
  that window to its three-pane minimum of 1030×700; the report shows the real size).
- Long code blocks (TOL-537): three notes with one fenced block of 710 lines (about 34 KB),
  fenced as `pine`, with no language and as `text`. Typing goes into the heading above the
  block, measured like the short note at 1920×1080. Its median may be at most twice the
  short-note median of the same run (`relativeToScenario` and `maxRatio`). Opening the note
  records `openStallMs`, the longest gap between animation frames while it opens, with a
  500 ms budget. It is one sample per open, too noisy to compare with `main`, so
  `"compareToMain": false` leaves it to that budget alone.
- Scrolling at 1920×1080: 40 wheel ticks down and 40 up over the long note and over the note
  list. Each sample is an animation-frame interval in which the view scrolled.
- The gate fails when an enforced budget is missed, or when a median rises versus `main` by
  more than both 25% and 8 ms. The `main` side is the newest recorded build of a commit
  already on `main`, started in the same run and alternated launch by launch with the
  candidate, so a busy or different machine slows both alike. A scenario that fails is
  measured up to three times and each build keeps the fastest attempt of each metric. Noise
  only slows a run down, while a real regression is slow in every attempt.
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
Wayland). `--diagnostics` adds two launches that never gate: 1920×1080 at HiDPI scale 2
(`GDK_SCALE=2` on a 3840×2160 Xvfb screen) and the accelerated override
(`WEBKIT_DISABLE_*=0`). On a host with no GPU the override falls back to Mesa software GL and
is slower than CPU paint, so only a real Linux device can show the GPU path is faster.

What Xvfb cannot prove: a real Wayland GPU session, the TOL-293 start crash, and fractional
scaling. Check those on a Linux device.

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
