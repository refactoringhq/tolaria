---
type: ADR
id: "0348"
title: "An invitation is an offer until it is accepted, and its seat is charged then; the server alone decides about seats"
status: active
date: 2026-12-27
amends: "0327"
---

## Context

ADR 0327 shared with people who already had an account, and added a member's paid
seat in the moment the owner confirmed it. Most people someone wants to share with
have no account yet, and an owner shouldn't pay for a member who never comes.

The shell also worked out by itself whether an invitation needed a seat
(`inviteStep`), from the list of people it had read before. The hosted front
decided the same thing again. The two could disagree: when a member left in
another window, when the plan changed, and for everything the shell can't know,
such as invitations that are still open or a trial's end. It also couldn't say
what the seat costs.

## Decision

**Someone with an account gets a single note at once. Everything else is an
invitation: a person without an account, and the whole vault for anybody. It works
for 14 days, and a seat is added and charged when it is accepted. The server alone
decides whether that takes a seat, and names the price.**

- `POST /api/shares` answers with a `share` or an `invitation`
  (`docs/web/hosted-api.md`). When the invitation would need another paid seat it
  creates nothing and answers `402 seat_confirmation_required` with what the plan
  costs now and with the seat, what is charged on acceptance, and when a trial
  ends. The dialog shows that, and Confirm repeats the request with `confirmSeat`.
  The shell asks no question of its own first, and never puts an answer without a
  readable price up for confirmation.
- An open invitation is listed above the people with access, until it is accepted
  or canceled, also after its 14 days. The owner can change its role, send it
  again, copy its link, and cancel it. Inviting the same person again renews it.
- An open invitation to a note counts as a guest place, and one to the vault as a
  taken seat, so that nobody agrees to one seat and is charged for three.
- The email's link proves the address: whoever opens it is logged in as the
  invited person, with an account made for them if they had none. A copied link
  only names the invitation, and whoever opens it has to log in as the invited
  person. The dialog says that when the link is copied.
- A GitHub username can't be emailed. The dialog says so, and offers the link
  instead of claiming that something was sent. It does the same when an email
  couldn't be handed over.
- Whoever accepted lands on the note or vault with `welcome=1` in the address. The
  shell says once that they are in and where they find it again, and takes the
  parameter off, so that a reload or a passed-on address doesn't say it again.
- When a record is gone because it was accepted or canceled in the meantime, the
  dialog reads the lists again and says so, instead of reporting an error.

The rest of ADR 0327 stands: who is a member and who a guest, five guests per paid
seat, and the public link. `addSeat` and `inviteStep` are gone.

## Alternatives considered

- **Charge when the invitation is sent**: simpler to explain, but owners would pay
  for people who never come, and ask for the money back.
- **Keep the shell's own check in front of the server's**: saves one request when a
  seat is needed. It is a second set of the same rules that is wrong whenever
  something changed elsewhere, and it knows no prices.
- **Let whoever has a copied link in**: easier for GitHub usernames, but such a
  link is passed on in chats, and it would open a whole vault to anybody.
- **Invitations that never run out**: a forgotten one would keep a guest place
  taken, and a door open, for years.

## Consequences

- An owner who invites a member during a trial is asked although nothing is charged
  yet. The dialog says from which day on it is.
- A seat can still fail to be charged when somebody accepts. The hosted front tells
  the person who accepts; the owner sees the invitation stay open.
- App and hosted front change together: with an older front the dialog still shares
  single notes with people who have an account, and nothing else.
