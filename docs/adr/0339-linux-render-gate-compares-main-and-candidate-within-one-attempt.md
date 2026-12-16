---
type: ADR
id: "0339"
title: "Linux render gate compares main and candidate within one attempt"
status: active
date: 2026-12-16
---

## Context

[ADR 0326](0326-linux-render-latency-gate.md) introduced comparison against a stored `main` build, retaining the fastest attempt for each build. [ADR 0331](0331-code-block-typing-cases-in-the-linux-render-gate.md) refined retries so each metric keeps its fastest attempt. Comparing the fastest candidate attempt with the fastest `main` attempt can still pair measurements taken at different times, when host load differs. On 2026-12-15, a test-only change failed at load 16 with 42 ms against 21 ms, although back-to-back measurements of the same builds were 35 ms against 32 ms (TOL-575).

## Decision

- Measure `main` and the candidate back to back in each attempt. This pairs their measurements under the same short-term host load; a load burst that slows one build also affects the other build in that attempt.
- Apply the regression limit to each paired attempt that measured both builds. A rise blocks only if the candidate exceeds the existing `main` comparison limit in every such attempt. The limit remains a ratio of 1.25 and a minimum delta of 8 ms; both conditions must be exceeded.
- Report the mildest paired attempt, so the report shows the least severe candidate rise among the attempts.
- Keep absolute budget checks based on the fastest attempts, as in ADRs 0326 and 0331. Do not change any budgets.

## Alternatives considered

- **Compare the fastest candidate and fastest `main` attempts.** Rejected because those values can come from different minutes and different host load, creating a misleading regression as in the TOL-575 test-only change.
- **Block on any paired attempt that rises.** Rejected because a single noisy attempt can produce a false failure; requiring the rise in every paired attempt filters that transient noise while retaining repeated regressions.
- **Remove the paired comparison and rely on absolute budgets.** Rejected because absolute performance varies with host load and cannot replace a same-run comparison against `main`.

## Consequences

Regression decisions compare like-for-like measurements and are less sensitive to load changes between attempts. Repeated candidate slowdowns still fail, while an isolated noisy pair does not. The report presents the mildest pair for diagnosis; absolute budget results continue to use the fastest samples. Budgets, the 1.25 ratio and the 8 ms minimum delta are unchanged.
