---
type: ADR
id: "0344"
title: "Tolaria Web uses the desktop's frame, with web content in the sidebar's slots"
status: active
date: 2026-12-27
amends: "0286"
---

## Context

ADR 0313 gave the desktop three panel levels: the sidebar lies on the window's
ground, the note list and the editor form one inset card, and sync, settings and
help float over the bottom of the sidebar. The browser was left out. It kept the
former bottom bar with its own sync pill, vault name, sharing entry and buttons,
and ADR 0286, 0288 and 0298 place things in that bar.

So Tolaria had two frames to maintain, and the web app looked like an older
version of the desktop app. Accounts, subscriptions and invitations are about to
add more web-only UI, which would have been designed for a bar the desktop no
longer has. Luca decided that features we add match the desktop's current
design language: floating buttons and no bottom bar.

## Decision

**The web app renders the desktop's frame and fills the sidebar's slots with web
content. No platform has a bottom bar.**

- `AppWorkspacePanes` sets `data-desktop-sidebar-chrome` for every main window.
  `data-browser-window` marks the browser for the few differences in `App.css`.
- `SidebarWorkspaceHeader` and `SidebarUtilityRow` take their content as slots.
  The desktop passes its vault switcher and the Git sync menu; the web passes
  `WebVaultMenu` and the sync pill.
- The pill says whether edits reached the server, and its popover says it in a
  sentence. While the sidebar is hidden the state shows only when something is
  wrong: at the window's bottom left, or in the top bar on a phone.
- Screen readers hear the state from one region that is always mounted, so an
  announcement is neither repeated nor lost when the pill moves.
- What only the desktop can do (Git, folders on this computer, external AI
  tools, updates) is left out of the web's palette and Settings through
  `platformCapabilities`, instead of being shown without effect.
- Phones keep panes that fill the screen, because an inset card would only take
  width from the note.

This replaces the status-bar parts of ADR 0286, 0288 and 0298. Their other
decisions stand.

## Alternatives considered

- **Keep the bar on the web only**: no work now, but two frames to maintain and
  a separate design for every web feature.
- **A top bar for account, sync and sharing**: common in web apps, but it takes
  height from the note and moves the web further from the desktop.
- **Always show the sync state, also without the sidebar**: the pill would cover
  the note list or the editor to say "Synced" nearly all the time.

## Consequences

- A change to the desktop's frame reaches the web without extra work. It can
  also break the web, so a change to `SidebarChrome.tsx` or the frame's CSS
  needs the browser tests in `apps/web/tests`.
- `StatusBar` and everything only it used are gone.
- New web surfaces have a place: vault actions in the vault menu, account
  actions in the account menu, and app-level notices in the banner stack below
  the card.
