---
name: attach-visual-evidence
description: >-
  Use when a coding agent finishes a product/UI card and must prove each success
  check with screenshots, recordings, or output before handing it off for
  review.
---
# Attach visual evidence before handoff

Goal: the reviewer can judge every success check from what's attached, without running anything. Any check without evidence counts as FAIL.

## Steps
1. Copy the card's numbered success checks into a checklist. Add any negative cases (what must NOT happen).
2. Capture evidence from the app users actually run (desktop app, iOS simulator or device; never a web preview or test harness standing in for it), at the named viewport or zoom level, at the current commit. If the real app can't run, mark those checks unverified; don't substitute:
   - stage the state the check is about: seed realistic data and do the action the change touched (drag if it changed a drag, reload if it changed persistence). An empty view or a page that only loads proves nothing
   - static state: a screenshot per check, cropped or annotated so the relevant point is obvious
   - a new control: one frame shows it from the default screen, before any hover or selection, with realistic data around it so any overlap is visible
   - motion, gestures, flows: a recording (60 fps when timing matters) plus the key frames: start, midpoint, end state
   - logic/perf: the command and its real output (timings, test results)
   - "match X" or a reference/mockup: a side-by-side, reference | result, same state and viewpoint
   - before | after: the difference must be visible at the point of the check. If the two frames look the same, that check FAILs
3. Identify each artifact with the build or commit it came from.
4. Review your own evidence against each check, point by point, especially the end-state frame. Mark each PASS or FAIL honestly. If something can't be reproduced or staged, say exactly what wasn't verified and why, so the owner can check it on device.
5. If any check FAILs, keep working; don't hand off.
6. Post one comment on the card: the checklist with PASS/FAIL, each item's evidence embedded or linked, the commit, links to the CI and deploy runs on the pushed commit, covering every test suite the diff reaches (e.g. mobile when shared code changed). A red post-push run or deploy is a FAIL, and the list of anything unverified. "Try it" steps start from the default screen, say where each control is, and use only what the card asked for. Then move it to review.
