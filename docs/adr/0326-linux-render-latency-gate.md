---
type: ADR
id: "0326"
title: "Linux render latency gate measures the real desktop app under Xvfb against a main build measured in the same run"
status: active
date: 2026-12-04
---

## Context

Three user reports of typing and scroll lag reached users without a required check stopping them (TOL-499, TOL-511, a Kubuntu report in Discord). On Linux, the start safeguards from ADR 0141 make WebKitGTK paint on the CPU, and that cost grows with the window area. The existing checks cannot see it. The core editor check (`pnpm perf`) runs headless Chromium in a 1280×720 page and is opt-in on CircleCI. The web big-vault check (`pnpm bench:web`) types in a 390×844 Chromium page. Neither starts the WebKitGTK desktop app or sets its start environment.

Agent boxes and CircleCI Linux machines have no GPU and no Wayland session, and they are often shared and busy. On the agent box, the same build measured 60–99 ms per keystroke at 1920×1080 depending only on host load, so a budget or baseline number recorded at another moment cannot detect a 25% regression.

## Decision

- Add `scripts/linux-render-perf.mjs`. It builds the Linux app (`pnpm tauri build --debug --no-bundle`, production renderer) and starts it under Xvfb through `tauri-driver` with `WEBKIT_DISABLE_DMABUF_RENDERER=1` and `WEBKIT_DISABLE_COMPOSITING_MODE=1` on a throwaway fixture vault. Real X11 input (xdotool) drives typing at 1920×1080 and 1000×700, and wheel scrolling of a long note and the note list at 1920×1080.
- Typing samples run from `keydown` to the second animation frame, one key at a time. Scroll samples are animation-frame intervals while the view scrolls. Medians and p90 are reported.
- The regression baseline is an app build, not a number. Passing runs store their stripped build, keyed by commit. Each run takes the newest stored build whose commit is on `main`, then starts it alternately with the candidate, launch by launch, on the same host. A median that rises by more than 25% and 8 ms fails. A failing scenario is measured up to three times, and each build keeps its fastest attempt.
- A stored `main` build that cannot be launched or measured (new host image, a test id the old build lacks) is dropped for that run: the report says so, only the budgets are checked, and a passing run records the candidate as the next baseline. An unusable baseline must never lock the gate; a candidate that cannot be launched still fails.
- Absolute budgets live in `.linux-render-perf-budgets.json`. Typing (50 ms median) is report-only until TOL-511 brings current `main` under it, while a rise versus `main` already fails. Scroll frame budgets are enforced.
- The gate is required in CircleCI (`validation/linux-render-perf`, `ubuntu-2404` machine, build cache `linux-render-perf-builds-v1-*`) and runs in the pre-push hook on Linux, with no manual parameter. Both run only when the change touches what the desktop app renders (`skip_unless_changed` in CircleCI, `--changed-since origin/main` in the hook), so web, mobile-only and docs pushes neither build the app nor need Xvfb and `tauri-driver`.

## Alternatives considered

- **Stored baseline numbers per host.** Rejected: host load moved the same build by 60% on the agent box, beyond any useful tolerance.
- **Calibrate Chromium budgets for CPU paint.** Rejected: Chromium does not use WebKitGTK's paint path or the AppImage start environment.
- **Build `main` in every run.** Rejected: it doubles the Rust and renderer build. A cached build of a passing `main` commit gives the same comparison for the cost of a cache restore.

## Consequences

The paired comparison catches changes that make CPU-paint typing or scrolling slower. On the agent box, a large blurred panel shadow failed typing at both window sizes and note scrolling, and an A/A run of `main` passed. Each Linux push and each CircleCI validation run gets several minutes longer. The first run on a machine, and the first CircleCI run on a new cache, check budgets only. A per-render layout cost such as the 2026.11.29 breadcrumb hook does not show on a short note, so the TOL-474 unit test stays its guard.

Xvfb cannot prove a real Wayland GPU session, fractional scaling, or the TOL-293 start crash. With no GPU, forcing the accelerated path (`WEBKIT_DISABLE_*=0`) falls back to Mesa software GL and is slower than CPU paint, so the `--diagnostics` launch for that override and for HiDPI scale 2 never gates. Those checks need a real Linux device.
