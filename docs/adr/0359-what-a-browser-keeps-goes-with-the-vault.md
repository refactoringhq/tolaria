---
type: ADR
id: "0359"
title: "What a browser keeps of a vault goes when the vault is gone"
status: active
date: 2026-12-29
amends: "0350"
---

## Context

On the hosted service people can now delete their vault and keep their account (TOL-676), and
start a new vault right away. What a browser keeps of somebody's own vault is stored under
their account (ADR 0350), and nothing says which vault it is from: the note list (ADR 0281),
the notes opened before (ADR 0282) and unsent changes (ADR 0315). The settings in
`localStorage` carry no name at all. So everything of the deleted vault would pass for the
new one's:

- The old list shows first, and stays. The new vault's server is asked what has changed since
  the list's commit, doesn't know that commit, and the app then keeps the list it has.
- Without a connection, notes open with the text they had in the old vault.
- Changes that were never sent to the old vault are sent to the new one.

It happens without a click in this browser, too: the vault was deleted in another one, or by
the nightly job, 30 days after the subscription had ended. ADR 0350 lets only the
`tolaria_account` cookie delete anything, and that cookie says nothing about vaults.

## Decision

**A browser notes which vault it keeps things of as the person's own. As soon as the front
names another one, or none, the app deletes the list, the opened notes, the unsent changes and
the settings, and starts again from the beginning.**

- **Which vault it is.** Its id lies next to the note list (`keptVault` in
  `packages/collab-client/src/entriesCache.ts`). It is deleted together with the list, and
  after everything else (`forgetOwnVault`), so a clean-up that didn't finish is done again. A
  browser from before this change has no id noted: then the account it remembers says which
  vault it was, and without that the front's first answer counts.
- **Who notices.** Every answer of `GET /api/account` is compared with that id
  (`settleOwnVault` in `src/lib/account/ownVault.ts`). An open page asks when its live document
  or a request is refused, also with the 503 that the front gives to somebody without a vault. A
  page that shows the vault that is gone keeps and sends nothing more, and is left: for `/`,
  where the new vault opens, or for `/onboarding` or `/shared`. A shared vault's page stays.
- **Unsent changes wait for the front.** They are sent only when the front has said within the
  last ten seconds who is here and which vault is theirs (`confirmAccount`). When it can't say,
  they are sent all the same: without the front they wouldn't get anywhere.
- **Deleting on the front's account page.** ADR 0350 lets two forms through the service worker.
  `POST /account/vault/delete` is the third: the worker asks before and after which vault the
  person has, and deletes what is kept of the one that is gone. A worker can't reach
  `localStorage`, so the front's page takes out the two names in it that say whose settings these
  are (`tolaria:device-owner`, `tolaria:hosted-account`), and `claimDevice` deletes the settings
  before the next vault opens.

## Alternatives considered

- **Every request names the vault, and the front refuses it when it is another one**, as it
  does with the account. This would be the safest. But the app starts before it knows the new
  vault's id, so the first start of every new vault would fail once and load again.
- **A cookie with the vault's id next to `tolaria_account`.** The app would know before it reads
  anything. But logging in, creating and deleting a vault and the nightly job would all have to
  keep it right, and a job can't set a cookie.
- **The vault's id in the names of everything that is kept.** What is unsent today would be
  orphaned, and the names of the old vault's things would still have to be found and deleted.
- **A list of the settings that belong to a vault.** Every new setting would have to be judged,
  and several don't say whether they are about the own or about a shared vault.
- **Keep the unsent changes for copying**, as it is done for changes the server refuses. The
  question before deleting says that the notes go, and these would be all that is left of them.

## Consequences

- After somebody has deleted their vault on the account page, their browser holds nothing of
  it. Another browser clears it away when the app there next hears from the front: about 1.5
  seconds after it starts, or when an open page loses its connection. Until then it shows the
  old list and name, and then it loads once more.
- What was unsent goes with its vault, also when the vault was deleted elsewhere. A repository
  that is connected again after its vault was deleted makes a vault with a new id, so changes
  from before aren't sent to it.
- Settings that are about shared vaults, such as the note last opened there, and chats with the
  AI go along.
- In a tab that was open while the vault was replaced elsewhere, text typed within ten seconds
  of the front's last answer can still end up in the new vault.
- With several tabs open, one that notices late can clear away a second time, and the new
  vault's first list and settings go along. The list is read again.
- If the browser refuses to delete, the page stays on what it has and tries again with the
  front's next answer.

### What triggers re-evaluation

- Somebody can have more than one vault of their own.
- A deleted vault can be brought back.
- Changes turn up in a vault that they weren't made in. Then every request should name its vault.
