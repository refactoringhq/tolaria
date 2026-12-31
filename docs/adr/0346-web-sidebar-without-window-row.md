---
type: ADR
id: "0346"
title: "Tolaria Web's sidebar has no window row, and mentions syncing only when something is wrong"
status: active
date: 2026-12-27
amends: "0344"
---

## Context

ADR 0344 gave the web app the desktop's frame unchanged: a window row on top of
the sidebar with its toggle, Back and Forward, and a pill over the bottom that
said whether edits reached the server. Accounts (TOL-634) then needed a place,
and the first drawings put the account button into that row.

Seen on the screen, the row had no job. The browser around the page has Back and
Forward already, there are no window buttons to line up with, and the row pushed
the vault's name down. The pill said "Synced" nearly all the time. In the cloud
edits are saved by themselves, so everybody expects that and nobody has to read
it. Luca decided to remove both.

## Decision

**On the web the sidebar starts with the vault's name and ends with one row of
buttons, the account button first. Syncing is mentioned only when something is
wrong.**

- `Sidebar` takes `titleBar`, which the web sets to `false`. The vault's name
  then stands on the line of the note list's title.
- The sidebar is put away and brought back from the note list's header, with the
  view commands (⌥⌘1/2/3), from the palette, or with a click on its divider. Back
  and Forward stay in the palette, and gestures keep working.
- The first slot of `SidebarUtilityRow` is `leading`: Git sync on the desktop,
  `AccountButton` on the web. Its menu says who is logged in and leads to Account
  settings, Billing, the docs and out. Without a hosted front there are no
  accounts, and no button.
- Of the sync states only `SyncProblem` (offline, a conflict) is shown. The pill
  has a line of its own above the buttons, so they never move. While the sidebar
  is hidden it floats at the window's bottom left, and on a phone it is in the
  top bar.
- The region for screen readers stays mounted and is silent while all is well.

The desktop keeps its window row and its Git pill. The rest of ADR 0344 stands.

## Alternatives considered

- **The row with only the account button**: 40 px of height for one button, and
  the vault's name still out of line with the note list.
- **A "Synced" pill that disappears after a while**: movement at the edge of the
  eye after every pause in typing, to say what is expected.
- **The problem pill between the buttons**: no extra line, but the buttons would
  jump whenever the connection drops.

## Consequences

- Nothing on the screen confirms that edits are saved. So everything that keeps
  edits from the server has to become a `SyncProblem` or a notice; a state that
  is only logged would leave people in the belief that all is well.
- `Sidebar` has one more difference between desktop and web, and a change to the
  window row or to its height needs a look at both.
- Whoever has no sidebar, like the guest of a single note, needs the account
  button in another place.
