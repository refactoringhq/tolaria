---
type: ADR
id: "0325"
title: "macOS moves deleted notes to the Trash"
status: active
date: 2026-12-02
---

## Context

[0045](0045-permanent-delete-no-trash.md) removed Tolaria's own Trash and made every delete permanent. In macOS apps ⌘⌫ moves the selected item to the system Trash, so users expect to be able to put a note back.

## Decision

**On macOS, deleting notes moves their files to the system Trash through `NSFileManager`.** Windows, Linux and remote vaults keep the permanent delete of 0045. Tolaria still has no Trash view or trash frontmatter.

## Consequences

- Deleted notes can be put back from Finder, including notes never committed to Git.
- On volumes without a Trash the delete fails and the note stays in place. It is never deleted permanently as a fallback.
- Folder deletion is unchanged and still permanent.
