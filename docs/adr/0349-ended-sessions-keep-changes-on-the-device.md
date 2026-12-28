---
type: ADR
id: "0349"
title: "When a session ends, the web app keeps what is written and sends it once the same person has logged in again"
status: active
date: 2026-12-27
amends: "0315"
---

## Context

Sessions on Tolaria Web end: after a time, when a password is reset, or because the
person logged out in another tab. The app had no word for it. Queued edits met a 401
and were tried again every 15 seconds without an end, because ADR 0315 counts it as a
passing error. An open note's document met the same 401 when it asked for its next
ticket, which ADR 0298 reads as "this was taken away from you", and closed. Nobody was
told to log in.

ADR 0315 also drops a queued edit as soon as its note is open, because the open
document delivers it. A document can only do that while it can connect again. After the
end of a session it can't, and a reload then lost the text.

## Decision

**A session that has ended is treated like a lost connection, not like a refusal. The
app says so once, keeps every change on the device, and sends them as soon as the same
person has logged in again, in whichever tab, without reloading the page. A page belongs
to the account it was loaded with and never sends anything as anybody else.**

- **Whose page it is** (`src/lib/account/pagePerson.ts`). The account in the
  `tolaria_account` cookie when the page loaded. As soon as the cookie names somebody
  else, the page is left: to the log-in page after logging out, to the start of the app
  for another person.
- **Noticing it** (`accountFetch.ts`). Every request the page makes in its person's name
  goes through `accountFetch`. A 401 rejects with `LoggedOutError`, which callers treat
  like a failed connection, and makes `accountStore` ask `GET /api/account`. Only that
  answer decides, because the front also answers 401 while it can't look the session up.
  Once it says that nobody is logged in, nothing more goes out.
- **Saying it.** A page that has just opened leads to the log-in page and back. A page
  somebody works in stays as it is: `SessionDialog` says once that the session has ended;
  after "Not now" a notice bar below the card says it until it is over, and the sync pill
  counts the unsent changes. Owners, members and guests read the same words. Visitors of a
  public link have no session, and nothing changes for them.
- **Writing on.** Open notes stay editable, and every change is kept in the outbox. An
  edit of an open note leaves it only once the note's document is in step with the server
  (`isInStep`), no longer because the note is open. What needs the server, such as
  renaming or deleting, is refused with a message, as without a connection.
- **Going on** (`sessionWatch.ts`, `src/lib/offline/sessionResume.ts`). "Log in again"
  opens `/login?next=/auth/done` in a new tab. The page after logging in tells every tab
  on the channel `tolaria-session`; the app also asks when the person comes back to its
  tab, and every 30 seconds while they look at it. Open notes then connect again and send
  their changes, the outbox is replayed, the list is read again, and a notice says how
  many changes went out.

## Alternatives considered

- **Send the person to the log-in page at once.** That is what most web pages do. It
  takes the note away in the middle of a sentence, and says nothing about whether the
  sentence is safe.
- **Log in inside the dialog.** The front has several ways to log in, by email, with
  GitHub and with a passphrase. A second place that handles them is a second place to get
  them wrong.
- **Take a 401 at its word.** One failed look-up on the front would then tell everybody
  who is working that they have been logged out.
- **Keep the changes in memory only.** They would be gone after a reload, which is what
  people try first when something looks wrong.

## Consequences

- Nothing typed is lost when a session ends, also after a reload: the log-in page comes
  first, then the note with everything written.
- The end of a session goes unnoticed while an open note's connection still stands, and
  what is typed keeps arriving. The app notices at its next request, when the person comes
  back to the tab, or when the connection drops.
- A note that isn't open can't be opened until the person has logged in again.
- Every new request to the front or to a vault's server has to go through `accountFetch`.
  One made with plain `fetch` takes the end of a session for a refusal.

### What triggers re-evaluation

- The front starts to cut open connections when a session ends.
- People can log in without leaving the app.
- Renaming, deleting or property edits have to work without the server.
