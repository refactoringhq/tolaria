---
type: ADR
id: "0327"
title: "Members take a paid seat, named guests are note-scoped and free, and public-link visitors are an anonymous link: subject on one note"
status: active
date: 2026-12-06
---

## Context

TOL-431 extends the sharing of TOL-237 (ADR 0298) with the pricing that is decided:

- Full vault access always costs a paid seat (seat billing itself is TOL-32).
- Named guests are invited to single notes, are free, and are capped at 5 per paid seat.
- The owner can let anyone with a note's link view, comment on or edit it, and revoke that at once.
- Guests and link visitors get no vault listing, git clone, MCP or CLI.

The card left two things open: how an anonymous link editor is attributed, and what abuse limits apply. Comparables studied:

- **Google Docs**: anyone-with-the-link as Viewer, Commenter or Editor. Anonymous people are shown as "Anonymous <animal>" with a random colour. Edits by them are attributed to "Anonymous" in version history. Turning the link to Restricted cuts access at once.
- **Microsoft 365 "Anyone" links**: view or edit, optional expiry, and admins can forbid anonymous editing. Anonymous editors appear as "Guest Contributor" or "Anonymous user" in presence and version history.
- **Dropbox and Notion**: public links are mostly view-only. Editing through a link needs a signed-in account (Dropbox Paper, Notion "Share to web" editing). Notion guests are page-scoped and free up to a plan limit, the model the card asks for.

## Decision

**A member is whoever holds a `*` share and takes a paid seat, confirmed in the Share dialog before the invitation is sent. Everyone else shared with is a named guest of their notes, free, at most 5 per paid seat. A public link is one record per note whose visitors all share the access ticket subject `link:<linkId>`, with exactly one `viewer` or `editor` grant on that note. They are attributed as "Link visitor" everywhere.**

- **Seats** (front end, `/api/shares`): `GET` reports `seats: { paidSeats, guestsPerSeat, guests }`. `POST` of a `*` share for someone who is not already a member is refused with `seat_required` unless it carries `addSeat: true`. A new guest above `paidSeats × guestsPerSeat` is refused with `guest_limit`. The shell checks the same rule first (`inviteStep`), so the owner sees the seat (for example `1 → 2 seats`) before Confirm, and Cancel sends nothing.
- **Links** (front end, `/api/shares/links`): `PUT { vaultId, path, role }` turns a note's link on or changes it, and `DELETE /api/shares/links/<id>` revokes it. `role` is `viewer`, `commenter` or `editor`. Until comments ship, `commenter` is granted as `viewer`. Every change pushes `POST /v1/access/revocations` for `link:<id>` with the grants that remain, so a downgrade or revoke closes open sockets at once.
- **Server rule** (protocol 1.12, `apps/server/src/accessTickets.ts`): a `link:` ticket with the `*` scope, a second grant or a non-`.md` scope is refused. The open server, not only the front end, guarantees that a link never lists the vault, never reaches another note, and never adds, moves or deletes a file.
- **Attribution: "Link visitor", not an animal.** The front end signs link tickets with `author: { name: "Link visitor" }`. Git trailers and note history then name the visitor as such, never as a member or guest. In presence, the visitor's window announces `visitor: "link"` and every viewer labels it "Link visitor" in their own language: the avatar reads "LV", the caret label says "Link visitor", and the list keeps the device ("Link visitor · Chrome · Windows") to tell two visitors apart. Random animals were rejected: they read as a person, cannot be told apart in git history, and the card asks for "link visitor" attribution.
- **Abuse limits.** The link token is unguessable (at least 128 random bits) and revocable at once. A link reaches one note and no files around it. A link editor cannot import attachments or create notes (structure changes need `editor` on `*`). All visitors of a link share one subject, so the server's per-subject rate limit and websocket caps (ADR 0292) bound the whole link, however many visitors it has. Every edit is a checkpoint the owner can restore (note history, TOL-421). Requiring sign-in to edit, as Dropbox and Notion do, is left to the front end as an option; it would turn a link editor into a named guest.
- **Shell.** `vaultAccess` treats a `link:` subject that does not hold exactly one note as malformed, so the page stays read only. The status bar says "Link visitor · Can edit" or "Link visitor · View only". A link visitor has no account, so there is no "Shared with me" or Share button for them. Git, MCP and CLI are already absent from the web shell (`platformCapabilities`).

## Options considered

- **One subject per link** (chosen): one revocation reaches every visitor, and the per-subject limits cap the link as a whole. Per-visitor subjects would need the front end to remember every visitor to revoke them.
- **Anonymous animals** (Google Docs): friendlier, but not an attribution the owner can act on, and not the card's "link visitor".
- **Sign-in required to edit through a link** (Dropbox, Notion): safest against abuse, but the card asks that a visitor with no account can edit.
- **Seat added after the invite, billed later**: the card asks for a visible seat charge before `Confirm`, and a cancel that adds none.

## Consequences

- Presence attribution is self-announced: a link visitor could announce another name. The authoritative attribution is the ticket's `author` in git and note history, which the visitor cannot change.
- `commenter` links read only until a comment feature exists.
- Hosted enforcement of seats, guests and links (the private front end) and Stripe billing (TOL-32) are separate cards. `apps/web/tests/shareFront.ts` mirrors this contract so the shell is tested against the real server.
