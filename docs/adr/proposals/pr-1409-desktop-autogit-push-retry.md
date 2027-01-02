---
type: ADR
id: "PR-1409"
title: "Retry desktop AutoGit pushes after network failures"
status: proposed
date: 2026-12-22
---

## Context

[AutoGit](../0067-autogit-idle-and-inactive-checkpoints.md) normally handles each idle or inactive period once. When a commit succeeds locally and the push reports a network failure, the outgoing commit can remain unchanged for the rest of that period. Waiting for another edit leaves other devices out of date.

## Decision

**Keep the failed push eligible on the existing AutoGit timer.** Only a Git `network_error` schedules a retry. Wait at least 30 seconds after the checkpoint finishes, doubling the delay on each consecutive network failure up to five minutes.

Retry only the affected active repositories. Check the branch, upstream and ahead/behind counts again. Use the existing push-only command when the local branch is still ahead and the remote has no new commits. A retry never creates a commit.

## Options considered

- Reuse the AutoGit timer and its checks for enabled Git, pending work and saved edits. This keeps retries within the lifetime of the app.
- Run the entire checkpoint again. This could commit newer edits or repeat failures in unrelated repositories.

## Consequences

A status refresh can remove files from the list of changes before outgoing commits appear. Those updates preserve the retry. New edits or a change of vault start a fresh checkpoint cycle. Authentication failures and rejected pushes still use the existing recovery paths.
