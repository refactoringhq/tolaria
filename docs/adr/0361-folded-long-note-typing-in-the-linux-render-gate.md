---
type: ADR
id: "0361"
title: "Folded long-note typing cases in the Linux render gate, with a ratio to the same note unfolded"
status: active
date: 2026-12-30
amends: "0331"
---

## Context

GitHub issue 1424 reported typing in a long note getting slower with every folded heading (TOL-689): 199 ms per key at 1,000 blocks and 754 ms at 2,500, against 7 and 13 ms with nothing folded. [ADR 0360](0360-folded-sections-hide-blocks-with-editor-decorations.md) fixed it. The Linux render gate of [ADR 0326](0326-linux-render-latency-gate.md) and [ADR 0331](0331-code-block-typing-cases-in-the-linux-render-gate.md) had no folded note, so nothing would catch the lag coming back.

## Decision

- The routine `folded` and diagnostic `folded-2500` comparisons (1920×1080, CPU paint) each open one of two generated notes of 10 sections, with 1,000 and 2,500 blocks (each section a heading, then paragraphs and bullet points). In each note the harness types the same 49 measured keys at the end of the last paragraph of the last section twice: first with nothing folded (`typing-fold-open-<blocks>-1920x1080`), then after folding sections 2, 5 and 8 with the side-menu caret, as a user does (`typing-fold-folded-<blocks>-1920x1080`). 3 of 10 sections folded is the report's setup.
- Start each state in a fresh app on an identical vault. Reusing the open editor left 57 extra characters in the target paragraph and allowed earlier saves to overlap the folded sample. Keep the two launches together for retries and repeat only the affected size.
- Each folded case fails the gate when its p50 is more than its ratio threshold times the p50 of the same note unfolded in the same attempt (`relativeToScenario`, `maxRatio`; a missing number fails). Host load slows both alike, so this rule holds on a busy or slower machine. It also fails on its p50 and p95 thresholds (`maxMedianMs`, `maxP95Ms`) and, like every scenario, on a rise versus the newest `main` build.
- On retry, keep the open and folded samples from the same attempt. Prefer a pair that passes all sample, absolute and ratio checks, then the lower folded median. Choosing each lowest median independently could discard a passing p95 or compare measurements made under different host loads. Evaluate regressions against main separately on the original pairs as in TOL-575.
- The unfolded cases are the reference: report-only and not compared with `main`, like the 120-section note of ADR 0331 (a slower long note is not what this gate guards).
- Long tasks are reported, not gated: in a 2,500-block note every key takes over 100 ms with or without folds, so the count says nothing about folds.
- Thresholds follow ADR 0331: at least 10 repeats on one commit and host, set above the slowest repeat with a margin justified by the spread, with the numbers in docs/PERFORMANCE.md and in the commit that sets them. From 13 repeats (3 of them with 7 busy cores): p50 100 ms and p95 130 ms at 1,000 blocks, p50 210 ms and p95 230 ms at 2,500, and a 1.5× ratio (slowest repeat 1.23). The build before the fix measured 489 ms (7×) and 6.7 s (40×).
- An older stall, unrelated to folds, sometimes makes the 2,500-block note type at about 4 s per key with nothing folded, on `main` too. The thresholds leave those repeats out; the ratio rule is not hurt by a stalled reference, and a stalled folded case is re-measured like any failing case.

## Alternatives considered

- **Steps in the `large` launch.** Rejected: the folds would stay in the editor for the cases after them, and a repeat would cost the whole `large` launch.
- **Fold through the editor API.** Rejected: the side-menu caret is the path users take, and it renders the fold the same way as a click does.
- **Absolute thresholds only.** Rejected as the only rule, as in ADR 0331: they come from one host, while the ratio to the same note typed in the same attempt holds on a slower machine too.

## Consequences

The routine gate adds two launches per build and attempt. The original combined launch timed out in CircleCI after replaying both sizes three times on the candidate and cached main. The cached build can take over six seconds per key at 2,500 blocks. Keep that pair available via `--launch folded-2500` or `--diagnostics` with its thresholds intact. The fold harness hovers the heading from the block below it and retries the hover and the click, because a slow build can miss them and the side menu can keep a position from before the note scrolled. Xvfb cannot prove the macOS WKWebView of the report.
