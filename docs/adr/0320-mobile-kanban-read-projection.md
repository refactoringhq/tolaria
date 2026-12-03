---
type: ADR
id: "0320"
title: "Mobile Kanban is a read-only projection of shared collection layouts"
status: accepted
date: 2026-12-03
Platform: mobile
---

## Context

TOL-396 brings the existing desktop Kanban configuration to the React Native
phone and tablet app. The vault remains the shared source of truth, and mobile
does not yet offer layout editing or card movement.

## Decision

Resolve a saved view's `presentation` from the parsed view YAML. For other
collections, read only the desktop-compatible YAML record in the active vault's
`layouts/` directory, whose URL-safe unpadded base64 filename must encode the
record's `collection` key. Convert its Kanban presentation into ordered groups
over the mobile workspace's resolved note list. Reuse mobile note rows, including
configured card fields and the existing note-opening callback. Phone boards page
one full-width column at a time; tablet boards show two virtualized columns.
Preserve configured column order, hidden columns and collapsed-column state.

No board-specific data is persisted and layout files are never rewritten by
opening or rendering a board. Missing or unsupported layout types continue to
render the existing List. External edits and Git refresh update the projection
through the existing workspace snapshot path.

## Consequences

- Desktop and mobile use the same vault files and collection keys.
- Mobile layout changes and card movement remain out of scope; TOL-397/398 own
  the later interaction and configuration work.
- Large columns use `FlatList` virtualization; release QA must still measure
  frame behavior with a large fixture before claiming the performance target.

## Alternatives

- A mobile-only board store was rejected because it would diverge from desktop
  and Git-synced vault configuration.
- Rewriting layout YAML during read was rejected to keep opening a board
  side-effect-free.
