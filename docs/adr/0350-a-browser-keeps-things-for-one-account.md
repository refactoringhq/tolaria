---
type: ADR
id: "0350"
title: "What a browser keeps belongs to one account, and goes when that person logs out"
status: active
date: 2026-12-27
amends: "0282"
---

## Context

A browser keeps the note list (ADR 0281), the notes opened before (ADR 0282) and unsent
changes (ADR 0315), each under the address of the vault's server. ADR 0282 gave every
credential a cache of its own, but on the hosted service all pages send the same one: the
front knows people by their session cookie. So everybody who logged in in the same browser
shared one list, one cache and one outbox. ADR 0282 named "more than one account per
browser" as a reason to look at this again, and with accounts, invitations and shared
notes that is ordinary.

Two more things came up:

- Logging out on the front's own pages deleted nothing, because only the app cleaned up,
  and it isn't running there.
- The page the service worker keeps for starting without a connection was fetched as `/`
  and without cookies. The front answers `/` depending on who asks, and a gate in front of
  the site, such as Cloudflare Access, answers a request without cookies with its own
  log-in page. Then the app didn't start offline.

## Decision

**On a hosted page the app keeps everything under the account the page was loaded with,
and reads only that account's part. Logging out deletes it, on whichever page it happens.
Somebody else who logs in deletes what the first person can get back from the server, but
not their unsent changes. The page kept for starting offline is always the app itself.**

- **Names.** The keys of note lists (`entriesCacheKey`) and unsent changes
  (`offlineEditDatabase`) start with the account's id. The credential names it, too
  (`Bearer <token>:<account>`), which makes the service worker's cache per credential one
  per person, and lets the front refuse a page that belongs to somebody else than the
  session. Where nobody is known the name is `none`. Servers without accounts and the
  desktop app keep the keys they had.
- **Settings** (`src/lib/account/deviceStorage.ts`). `localStorage` has no part for each
  person, so the last note, the views, chats with the AI and the like are deleted as soon as
  somebody else uses the app. How it looks on this device stays: theme, zoom, panels.
  `claimDevice` does that before the page reads anything.
- **Who may delete.** Only the `tolaria_account` cookie. With `none` the person logged out,
  and everything of theirs goes, unsent changes included. With another id the others' lists,
  notes and settings go, while their unsent changes wait under their own name until they log
  in again. Without the cookie nothing happens, and a session that merely expired keeps it.
- **Logging out on the front's pages** (`src/lib/offline/serviceWorkerRuntime.ts`). The
  service worker passes the two forms that end a session on to the front, asks before and
  after whose session it is, and deletes that person's things once nobody is logged in. ADR
  0282 let no write through the worker; these two are the exception.
- **The page for starting offline** is fetched as `/index.html`, with the reader's cookies,
  and kept as `/`. An answer that led to another page is not kept.

## Alternatives considered

- **Delete everything whenever the account changes.** Somebody whose session has ended would
  lose what they hadn't sent (ADR 0349) because another person used their computer.
- **A database per account.** Easy to delete, but the names of the others' databases have to
  be found first, and not every browser we support can list them.
- **Let the front send `Clear-Site-Data` after logging out.** It clears more than it should,
  such as the theme and the service worker, and Safari has understood it only since version 17.
- **Encrypt what is kept.** The app must start without a connection, so the key would have to
  lie next to it.

## Consequences

- Nobody sees the notes of the person before them, online or offline, and after logging out no
  notes are left in the browser.
- Logging out on one of the front's pages deletes unsent changes without a question. The app's
  own "Log out" counts them and asks first.
- What a visitor typed into a public link's note and couldn't send belongs to no account. It
  stays until it is sent, also when somebody logs out.
- After this change every browser reads its list and notes once more, because their names are
  new. Unsent changes from before aren't carried over.
- A new key in `localStorage` counts as personal unless it is added to `OF_THE_DEVICE`.

### What triggers re-evaluation

- One browser is used by several people at the same time, with a way to switch between them.
- People expect unsent changes to survive logging out.
- The front sends each account a credential of its own.
