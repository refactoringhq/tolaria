---
type: ADR
id: "0351"
title: "An ended subscription leaves a vault to read: what would change it isn't offered, and it comes back by itself"
status: active
date: 2026-12-28
amends: "0298"
---

## Context

On the hosted service a vault belongs to its owner's subscription. When that ends, the vault
stays for 90 days, and the front lets everybody only read it: it gives out read tickets, and
answers writes, invitations and links with a refusal. The app knew nothing of this. It would
have offered every action and shown an error for each, and the owner wouldn't have learned why.

Two states before that need a word, too: a trial that ends in a few days, with a card that
will be charged, and a payment that failed while Stripe still tries again.

The app already had one kind of vault it only reads, a whole vault shared to view (ADR 0298).
There the editor was read-only, but "+", the sidebar's menus and the commands for new notes
were still offered, and failed.

## Decision

**A vault that can only be read offers nothing that would change it. For the own vault that
follows from the account's subscription, for somebody else's from the rights the server
reports. A notice in the workspace says why and what can be done, and everything comes back
as soon as the page learns of a new subscription, without a reload.**

- **One source.** `vaultAccess` has a new state for the own vault, `locked`. It isn't kept
  anywhere: `getVaultAccess` answers it while the account says `billing.readOnly`. The app
  relies on that one field and not on the status or on dates, which the front settles.
- **Actions disappear, they don't fail.** A pane doesn't offer an action whose callback is
  missing. `useAllowedChanges` takes the callbacks that change something out of all panes'
  props in one place, and `mayRunCommand` does the same for the command palette, the menus
  and shortcuts. Both know two rights: changing the vault (adding, moving and removing files,
  types, views) and changing the open note.
- **What only changes the look stays**: layout, sorting, the note's width, the panels. These
  are choices of this browser. Reading, searching, copying, exporting and renaming the vault
  stay as well.
- **Notices** (`SubscriptionNotices`) use the bar under the workspace that also says that a
  session has ended, one at a time and the session first. The trial's notice comes three days
  before its end and can be put away; it comes back once for the last 24 hours. The others
  stay, because they are about losing something. Members read who can renew the vault, and
  never a price or a payment button. Guests and visitors of a link only see that their note
  can be read.
- **When the page asks.** A notice makes the page ask again at every return to the tab. Without
  one it asks at most once a minute, and whenever a live note is refused.

## Alternatives considered

- **Let every action check the vault itself.** Dozens of places, and the next new action would
  be offered again. Leaving out the callback fails to nothing instead of to an error.
- **Disable instead of leaving out.** Rows of grey buttons that say nothing about why. The
  notice says it once.
- **Reload the page when the subscription changes.** Simple, but it would close the open note
  and lose the place in it, and somebody who has just paid would wait for the app again.
- **A list of commands that are allowed, as for guests (ADR 0347).** Guests have a handful of
  commands. Here nearly all stay, and a list of what goes is shorter and easier to keep right.

## Consequences

- Viewers of a whole vault lose the "+" and the menus that never worked for them.
- A new action or command that changes something has to be added to `allowedChanges.ts` or
  `changingCommands.ts`. If it is forgotten, it is offered and the server refuses it, as before.
- The front tells open pages nothing when a subscription ends. Somebody who is typing at that
  moment goes on until the page asks or connects again. Changes the server then refuses stay
  on the device to be copied.
- Dates and amounts come from the front and are only worded here.

### What triggers re-evaluation

- The front starts to tell open pages about a changed subscription.
- A plan that limits something other than writing.
