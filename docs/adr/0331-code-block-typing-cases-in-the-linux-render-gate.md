---
type: ADR
id: "0331"
title: "Code-block and long-note typing cases in the Linux render gate, with a ratio to the normal note of the same run"
status: active
date: 2026-12-09
---

## Context

A Discord report (vendec, 2026-12-08) measured 35 ms per key in a normal note and about 713 ms next to one 710-line `pine` code block, 5.3 s with no language. TOL-537 fixed the cause and added three 710-line code-block typing cases (`pine`, no language, `text`) to the Linux render latency gate of [ADR 0326](0326-linux-render-latency-gate.md), with a 100 ms median budget and a 2× ratio to the normal note. That gate still reported median and p90 only, had no long-task count, no shorter or longer block and no long note. Luca asked for a permanent threshold, set from measured before and after numbers, so typing next to long code blocks cannot regress again (TOL-541).

## Decision

- The code-block cases stay in the gate's `large` launch (1920×1080, CPU paint), next to the short-note case they are compared with. Each types the same 49 measured keys (`keydown` to the second animation frame, one key at a time, the vendec method) in the heading above the block, never inside it. The cases are the 710-line block as `pine`, with no language and as `text`, plus 100 and 1,500 lines of `pine`, named `typing-code-<language|none>-<lines>-1920x1080`. A 120-section note (`typing-long-note-1920x1080`) is typed at the end of the launch, after the scroll checks, so its edit cannot change them. All notes are generated; no real vault is used.
- Every typing case reports p50, p90 and p95, and the count of main-thread tasks over 50 ms while the measured keys were typed. WebKitGTK has no Long Tasks API, so the typing probe counts them from the callbacks it already needs for the key-to-second-frame time: for each measured key, the gaps from `keydown` to its handler, from the handler to the first frame and from the first to the second frame. A gap over 50 ms is one long task. The probe adds no timer and nothing else that runs while keys are typed, and a probe installed for an earlier note removes its listeners, so measuring cannot slow the keys it measures. The count is gated on the three 710-line cases (`maxLongTasks`, a missing count fails) and reported for the others.
- A 710-line code-block case fails on its p50 (`maxMedianMs`), p95 (`maxP95Ms`) or long-task count (`maxLongTasks`) threshold, and when its p50 is more than 2× the `typing-1920x1080` p50 of the same run (`relativeToScenario`, `maxRatio`; a missing number fails). A rise versus the newest `main` build fails as for every scenario (ADR 0326). The open-stall budget of TOL-537 stays, and as on `main` the single-sample open stall is held to that budget alone (`"compareToMain": false`), never to the main build.
- The 100- and 1,500-line cases and the long note are report-only and not compared with `main` until TOL-552 sets their thresholds from their own repeats.
- Thresholds come only from measured numbers: at least 10 repeats on one commit and host, each threshold above the slowest repeat with a margin justified by their spread, and those numbers in the commit message that changes them.
- A re-measured scenario keeps the fastest attempt of each metric, not of the whole scenario. With two metrics (typing and the open stall), keeping a scenario only when every metric is faster let one noisy open-stall sample stick through all three attempts; noise only slows a run down, so each metric's fastest attempt is the honest one. This refines the retry rule of ADR 0326.
- `--launch <name>` (and `pnpm perf:linux:typing` for `large`) measures one launch alone, for repeats and before/after runs.

## Alternatives considered

- **A separate typing launch.** Rejected: it would duplicate the TOL-537 cases and start the app once more per build; the `large` launch already holds the reference note.
- **Count long tasks with `PerformanceObserver`.** Not available in WebKitGTK. The Chromium harnesses (`pnpm perf`, `pnpm bench:web`) keep using it.
- **A timer heartbeat in the page** (a 10 ms `setTimeout` whose late ticks are long tasks). Used first and rejected: it ran for the whole launch, every typing step added one more, and on a loaded box the extra main-thread work made the paired medians jumpy enough to fail the rise rule on a change with no app code.
- **Absolute thresholds only.** Rejected as the only rule: host load moved the same build by 60% on the agent box (ADR 0326). The ratio to the normal note of the same run catches a code-block-only slowdown on any host.
- **Type inside the block.** Rejected: the report is about typing elsewhere in a note that contains a long block.

## Consequences

After the TOL-537 fix the `large` launch takes about two minutes on the agent box. A build that brings the lag back takes about 20 minutes to fail, because the 1,500-line block costs seconds per key and failing launches are measured three times. Xvfb cannot prove a real Wayland GPU session or the vendec CachyOS hardware, and this host does not reproduce the vendec gap between `pine` and no language.
