---
type: ADR
id: "0321"
title: "Share Kanban layout rules across desktop and mobile"
status: accepted
date: 2026-12-04
Platform: desktop, mobile
---

## Context

TOL-505 found that desktop and mobile each implemented group-value and column
ordering rules, while mobile also parsed presentation blocks and encoded layout
filenames independently. The copies had diverged on the saved position of the
empty-value column.

## Decision

Keep the TypeScript collection key, filename, presentation, grouping, and column
ordering rules in one shared module used by desktop and mobile. Preserve the
existing Rust layout writer and assert its URL-safe UTF-8 filename against the
same fixture used by mobile.

## Consequences

- A change to a shared TypeScript rule has one implementation and tests at both
  call sites.
- Desktop and mobile continue reading and writing the existing layout format;
  mobile remains read-only and opening a board does not persist settings.
- Rust and TypeScript must retain the shared filename contract test.

## Alternatives

- Keeping platform copies was rejected because their ordering already diverged.
- Moving persistence into TypeScript was rejected because the Tauri command owns
  desktop filesystem writes.
