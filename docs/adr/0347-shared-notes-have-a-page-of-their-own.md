---
type: ADR
id: "0347"
title: "Someone else's single notes open without the vault around them, listed by the browser from what was shared"
status: active
date: 2026-12-27
amends: "0327"
---

## Context

Sharing (ADR 0298, ADR 0327) opened a shared note inside the owner's vault: at
`/vaults/<id>/` with the sidebar, the note list and every command. For someone
who got the whole vault that is right. A guest, who got single notes, and the
visitor of a public link saw a vault that looked broken: an empty sidebar, a note
list without notes, a Share button and "New note" that the server then refused.

The server is right to refuse. "Nobody who is not a member lists the vault" is
checked at one place in the hosted front, and it keeps the titles, the number and
the existence of all other notes from people who were given one. So the page has
to work without a listing.

## Decision

**People with single notes see these notes and no trace of the vault around them.
Their list is made in the browser from the notes their access names; no server
lists anything for them.**

- `SharedNotesReader` is the one question the shell asks: `guest` (single notes),
  `visitor` (a public link) or null (a whole vault, the own one or a shared one).
  The answer comes from `vaultAccess` and is remembered per vault, so that the
  next visit starts with the right page instead of changing it on the way.
- `withSharedNotes` wraps the web's vault backend. For these people it reads the
  notes named by their grants and makes list, search and reload from them. Links
  to other notes are gray, because nothing is known about their targets.
- There is no sidebar. "Shared with me" stands beside the note when a guest opens
  it, across everybody who shares with them, and leads from vault to vault. The
  account button and the pill for sync problems float at the window's bottom left.
- A visitor sees the note, who shared it, "Log in" and "Try Tolaria". With edit
  rights a small pill says that others see them as "Link visitor". Someone who may
  only read isn't told who else is in the note. A person's email address or
  username is never shown to visitors.
- Commands are allowed by name (`sharedNotesCommands`), not forbidden by name. AI
  is off: it works on a whole vault.
- `/shared` is the first page of people who have shared notes and no vault. It
  opens the first note, or says that nothing is shared yet.
- An address names one note. When its owner deleted it, moved it or stopped sharing
  it, the page says so and opens no other note in its place: whoever follows a link
  would take that one for the note they were sent. The same happens to a note that
  is taken back while it is open and others stay: it closes, and leaves the list. A
  note that only couldn't be loaded is said to be that, and can be tried again.
- A public link is `/links/<token>/`, turned on with `POST /api/links` and off
  with `DELETE /api/links/<id>`. Its role is `viewer` or `editor`; `commenter`,
  which ADR 0327 already granted as `viewer`, is no longer offered. When a link
  stops working while it is open, the page loads once more and the front says so,
  in the same words it has for a link that never existed.

The rest of ADR 0327 stands: seats, the `link:` subject with exactly one note,
"Link visitor" in presence and history, and the abuse limits.

## Alternatives considered

- **Let the server list what was granted**: a second place that decides what may
  be listed, and the one mistake that matters here is a title too many.
- **Hide the vault's controls one by one**: every new control would show up for
  guests until somebody remembers them. An allow-list fails the other way round.
- **Mix shared notes into the person's own vault**: two servers behind one list,
  equal paths in both, and one offline store for the notes of several people.

## Consequences

- A new command, menu or panel is not there for guests and visitors until it is
  let in on purpose.
- The browser reads every note a guest was given to make the list. Somebody with
  hundreds of single notes from one vault would wait; the whole vault is the
  better way to share that much.
- Images and other files of a note don't show for these people. A link reaches one
  note and no files around it (ADR 0327), and that has not changed.
- The list shows a note's title as it was when it was shared, except in the open
  vault, whose notes the page has read.
