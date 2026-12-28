---
type: ADR
id: "0353"
title: "On the web a deleted note comes back out of the vault's history: at once with Undo, later from a list, and still without a trash"
status: active
date: 2026-12-28
amends: "0045"
---

## Context

ADR 0045 made deleting permanent, with one question before it. Whoever regrets it recovers the
note from the vault's git history, which on a computer is a command in a terminal.

On the hosted service a vault need not be on anybody's computer. There the question's advice,
"You can recover it from Git history", is no help, although the server still has every word of
the note.

The server can now say which notes are gone: `GET /v1/deleted` reads them from the history,
with who deleted them, when, and the last checkpoint that has them (protocol 1.13).

## Decision

**In the browser a deleted note can be taken back: right away with "Undo" in the message that
says it is deleted, and later from "Recently deleted". Deleting itself stays what it was: the
file is gone from the vault, and the history is the only place that still has it. The desktop
app keeps ADR 0045, with its question and its words.**

- **Nothing is marked, moved or cleaned up.** There is no trash folder, no `trashed` field and
  no job that empties anything. The list is asked for when it is opened. Restoring writes the
  note's last version back to its old place as a new change.
- **"Undo" doesn't use the history.** The app reads a note before it deletes it and writes this
  text back as a new note. So it works without a connection, through the outbox like any new
  note, and with the words that were typed a moment before.
- **How far back** the list goes is the plan's `historyMonths`, which the hosted front names.
  The question and the empty list say the number. Without a limit, and with a server that
  doesn't say, no number is named.
- **A newer note is never touched.** If something else has the old place when "Undo" writes, the
  note comes back as a copy beside it. "Restore" asks the server for a place that is free
  (`ifAbsent`). The server looks and writes in one step and otherwise refuses, and the app says so.
- **The list is a selection like a type or a folder** (`filter: "deleted"`) and takes the note
  list's place. A chosen note lies over the editor, which stays mounted and can't be reached
  meanwhile. It is shown as rendered markdown, because the editor writes into live documents.
- **For whoever may change the whole vault**, and only where the server announces
  `history.deleted`. Guests, visitors of a link, people who may only view and everybody in a
  vault that is read-only (ADR 0351) have neither the menu entry nor the command. The server
  answers the list only to people who can read the whole vault.

## Alternatives considered

- **A trash.** What ADR 0042 planned and 0045 took out again: fields in the notes, filters in
  every list, a job that empties it. Other apps that open the vault would show the deleted
  notes among the rest.
- **Delete only when "Undo" has gone.** Nothing would have to be written back, but the note
  would stay if the tab is closed in these seconds, and others would still see it.
- **"Undo" as a restore from the history.** One way instead of two, but it needs the
  connection, and a list first to find the checkpoint.
- **The list in a dialog.** A note needs the editor's room to be read before it is restored, and
  on a phone the panes already are what a dialog would have to become.

## Consequences

- Only notes come back. Other files, such as images and `.zip` files, are gone, and the question
  before a folder is deleted says so. A folder has no "Undo", its notes are on the list.
- Deleting waits until the server has written what was typed last, at most a few seconds. The
  note leaves the list at once, and a message says that it is being deleted.
- `historyMonths` limits what the app offers. The repository keeps everything, and the server
  answers for any time it is asked about.
- The list has every note of that time, however many there are. Git needs seconds to go through
  a long history, so the server hands the list out in parts, and the app loads the next one when
  the end of the list comes near. A search has seen all of them only once the last part is there.
- A message can now carry one action. It stays eight seconds, waits while the pointer or the
  focus is on it, and its button is a stop for the keyboard.
- Math, callouts and other blocks of the editor appear as their markdown before a note is
  restored.

### What triggers re-evaluation

- The desktop app should get the list, too: its own git history could answer the same question.
- Files other than notes, or whole folders, should come back in one step.
