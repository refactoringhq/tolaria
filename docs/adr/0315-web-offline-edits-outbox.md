---
type: ADR
id: "0315"
title: "Web offline edits: a device outbox replayed through the server's stale-write rule"
status: active
date: 2026-11-29
---

## Context

ADR 0282 made Tolaria Web open the last vault without a network, read-only: the editors could not change, and nothing was kept to send later, because offline editing needed its own conflict design. TOL-422 asks for that design. A user whose network drops must be able to keep editing an existing note and to create a new note; both must survive a reload while still offline and reach the server when the network is back. A note that also changed on the server meanwhile must keep both versions, and ordinary offline typing must not show a data-loss dialog.

Conflict presentation was not decided, so three comparables were checked:

- **Google Docs offline** merges offline typing operation by operation when it reconnects. It has a live operational document for every file; Tolaria's server has a Yjs document only while a note is open, and rebuilds it from markdown otherwise.
- **Obsidian Sync** merges markdown changes with a text diff and, when it cannot, keeps the other side as a separate conflict file in the vault.
- **Dropbox** keeps the file that reached the server first at its path and saves the later upload next to it as "(conflicted copy)".

Tolaria already has the Dropbox and Obsidian shape: a stale `PUT` with `If-Match` becomes a conflict copy next to the note (protocol 1.0, `files.conflict-copy`), the desktop gets the same for a stale write, and the web shell shows `ConflictCopyNotice` and marks copies in the list (ADR 0290).

## Decision

**Offline, the web build keeps note edits and new notes in an outbox on the device (IndexedDB). On reconnect each one is written with the revision it was based on, so the server's stale-write rule decides: an unchanged note takes the edit, and a note that changed meanwhile keeps the server's version while the offline version becomes a conflict copy, which the shell announces. A note whose live document was open when the network dropped stays editable, and its provider sends the edits itself.**

- **Outbox** (`src/lib/offline/offlineEdits.ts`, stored by `offlineEditStorage.ts`). One entry per note: its latest markdown, the revision the first offline edit started from (`null` for a note created offline), and `live` when every edit was typed into a live document still open. Stored in IndexedDB as one record per note (and one per refused edit), keyed under the vault's entries-snapshot key; every change reads and writes its record in one transaction, so two tabs of the vault never overwrite each other's edits. A page reads the outbox when it starts and again before each replay, and replays hold a browser-wide lock (`navigator.locks`), so an edit another tab kept is sent and one it already sent is not sent twice. Cleared with the rest of the offline data when the account signs out or is deleted (ADR 0282).
- **Saving outside a live document.** On a Tolaria remote, `persistContent` hands every note body to `saveRemoteNoteContent` (a sheet, a note whose live document is not open yet, any note offline); nothing goes to the browser mock. Online it is written at once with `If-Match` on the revision the editor loaded the note at, or this page last wrote (`noteRevisions.ts`; a read only counts once the editor opens the same content, so a prefetch or any other read does not move it, and a rename carries it to the new path), so a version saved elsewhere since is never overwritten: the server keeps it and stores the save as a conflict copy, the shell says so, and the note's next saves go on into that copy until the note is loaded again; the copy is read for its revision as soon as it is made, so those saves never overwrite a change made to the copy elsewhere (that becomes a copy in turn). A note's saves run one at a time, in order. Offline, while the note has an edit waiting, or when the server cannot be reached (network error, 5xx, 401, 408, 429), the save goes to the outbox instead (`keepOfflineNoteContent`), on the same revision. A note the editor did not open on this page has no revision and is saved on `null`, so the save (or its replay) can only create the note or become a conflict copy, never overwrite a version the editor never showed. A save the server refuses for good fails like any other save, and the note stays unsaved. `createRemoteNote` keeps a new note in the outbox at its path. The untitled rename waits until the note is opened online again. Online, a note's waiting edit is sent before the note is read, renamed or deleted, or its folder renamed or deleted (`withOfflineEdits`), so none of them acts on a version the server does not have yet, and a deleted note never comes back from the outbox. Renames, deletes, property edits and attachments stay refused offline, as in ADR 0282.
- **Reading offline.** `createVaultBackend` wraps the remote backend with `withOfflineEdits`: a note in the outbox reads as last typed, and a note created offline is listed, also after a reload.
- **Editing offline.** The editors are no longer read-only offline. No live document is opened offline; a note opened offline, or one with an unsent offline edit, is edited as markdown until its edit is sent, so a document opened from the server's older file never races it. A note already bound when the network drops keeps its document, editable: the provider keeps the edits and sends them on reconnect, and the markdown is also kept in the outbox, marked `live`, in case the page reloads before then (`liveOfflineEdits.ts`). On replay a `live` entry whose document is still open on the page is dropped, because the document delivers it.
- **Replay** (`offlineEditReplay.ts`, scheduled by `offlineEditSync.ts`). At startup, on the browser's `online` event, 1 s after an edit is kept while online, and every 15 s while something failed. Each entry is one `PUT`: `If-Match` on its base revision, or `If-None-Match: *` for a new note. Replays run one at a time, and can be limited to some notes. A written entry is dropped, or rebased on the stored revision when it was typed again meanwhile; a conflict copy is announced to `WebSyncPill`, which shows `ConflictCopyNotice`, and the note list reloads. An entry the network or a passing error (401, 408, 409, 425, 429, 5xx) fails for stays queued. An entry the server refuses for good (any other 4xx: no write access any more, too large, not a vault path, or a conflict it kept no copy of) leaves the queue, so the note syncs again, and is kept apart on the device, each refusal on its own; a notice tells the user, offers to copy its text, and lets it go when closed.
- **Copy.** The sync pill reads "Offline · saved on this device" instead of "Offline · read-only".
- **Shell files loaded before the worker took over.** Registration now waits until the worker controls the page (or 10 s) before handing it the files the page already loaded. Before, a lazily loaded chunk fetched in between (the editor's CSS) was never cached, and the editor could not open offline. A file whose request was still running when the worker took control is handed over as it finishes (a `PerformanceObserver`, for a minute), since WebKit may then serve it from memory without ever asking the worker.
- **Save scope on the web.** Note paths on a remote are vault-relative, so `useAppSave` takes the whole vault as the save scope there (`persistenceScopeFor`); before, every save outside a live document was dropped by the desktop's folder check.

This supersedes the read-only parts of ADR 0282 (read-only editors, "no edit kept to send later", the "Offline · read-only" pill). Its caches, per-account keys, registration and clearing stand.

## Alternatives considered

- **Persist the Y.Doc offline and merge it on reconnect.** Yjs merges two histories exactly, but a server that rebuilt the note's document from markdown (lost snapshot, a desktop push meanwhile) holds a different history, and merging an offline history into it duplicates the note. Markdown with a base revision cannot duplicate.
- **Merge three ways on the client before writing.** Fewer conflict copies, but it needs the base file's content, which the cache does not keep for every revision, and a second merge implementation next to the server's. The server's rule is atomic and already answers the desktop the same way.
- **Keep the offline version at the path and move the server's to the copy** (as ADR 0290 does for a live fork). That needs two writes that can race another device, and the server's version was already acknowledged to whoever wrote it.

## Consequences

- Offline typing never shows a dialog. A conflict shows the same notice and list badge as a desktop conflict, and both versions are in the vault and in git.
- The offline version is the copy when the server changed meanwhile; the user merges by hand if they want one note.
- A page reloaded while offline after typing into a note that was open live replays that markdown on the document's last known revision. If the server flushed newer edits of that document after the network dropped, the replay becomes a conflict copy holding everything typed; nothing is overwritten.
- Signing out while offline deletes unsent edits, like every other offline copy of the vault.
- Notes the service worker never cached still cannot be opened offline.

### What triggers re-evaluation

- Users report frequent conflict copies from short outages.
- The server keeps every document's Yjs history durably, so offline Yjs updates can be merged without duplication.
- Offline renames, deletes or property edits become a requirement.
