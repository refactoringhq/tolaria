---
name: review-against-card
description: >-
  Use when checking finished agent work against its product card before it moves
  to review or QA: by the coding agent as a self-check, or by a PM as a last
  resort.
---
# Review work against its card

Goal: catch gaps before a human does. The card is the spec; the attached evidence is the proof.

## Steps
1. Re-read the card: outcome, constraints and non-goals, numbered success checks, evidence requested. Re-fetch its comments right before handoff: any feedback posted after the pass started is part of the spec, and its checks must be covered too.
2. For each success check, find its evidence. Judge it from the evidence itself, not from the agent's summary. Missing, blurry, wrong build, or wrong viewport counts as FAIL.
3. Check the outcome as a user would: does the end state actually deliver what the card says, or a plausible-looking approximation? Compare against any reference or comparables note on the card. A new element must match the existing ones of the same kind (size, padding, icons): compare them side by side. A new control must not cover or crowd existing content.
4. Check scope: did anything that must not change, change? Any new control, setting or behavior the card didn't ask for is a FAIL: remove it and suggest it in a comment instead. Look at the diff's footprint for unrelated edits. A change that edits, stubs or weakens the test, gate or check that judges it is a FAIL, unless the card asks for that change.
5. Check for regressions from the diff, not from the plan: list what the changed code also reaches (shared helpers, other platforms in scope, empty/error states) and check those flows and test suites. For a bug, search for other places with the same cause. Fix them in the same change, or list them on the card.
6. Verdict:
   - all PASS: confirm the card's commits are still on main (not reverted), then move on, noting anything unverified for the owner
   - any FAIL: list each failed point with what's missing, and send it back to work (as the agent: keep working; as a PM: comment and move it back)
7. If the same point fails a second time, the next pass first reproduces the owner's exact case in the running app and shows the before state, then fixes it.
8. If a card that passed this review later turns out wrong, note what the card or this review missed, so the card-writing and review steps get fixed, not just the bug.
