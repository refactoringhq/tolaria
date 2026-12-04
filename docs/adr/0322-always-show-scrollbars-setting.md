---
type: ADR
id: "0322"
title: "Always show scrollbars is an installation-local Settings switch"
status: active
date: 2026-12-04
---

## Context

The desktop workspace surfaces change hid native scrollbars across the app with a global `scrollbar-width: none` / `::-webkit-scrollbar { display: none }` base rule. TOL-480 restored a thin scrollbar only for the regular note editor. People who scroll with a pen tablet, or with a mouse that has no wheel, cannot scroll the other areas because dragging a scrollbar is their only way to scroll. The owner chose an explicit setting over automatic pen detection.

Comparable tools: Windows 11 has an on/off "Always show scrollbars" switch under Accessibility > Visual effects; macOS offers a three-way "Show scroll bars" choice (automatic / when scrolling / always); VS Code exposes per-surface visibility settings such as `editor.scrollbar.vertical`.

## Decision

- Settings > Appearance gets one switch, **Always show scrollbars**, stored as installation-local `settings.always_show_scrollbars` (`null` = off). A single switch matches the Windows wording and covers the need without a three-way choice, because "off" must stay exactly today's look.
- `useScrollbarVisibility` (called from `useAppPreferences`, so the main window and the AI workspace window both follow it) sets `data-always-show-scrollbars` on `<html>` only while the setting is on.
- One unlayered rule set in `src/index.css`, scoped to that attribute, gives every native scroll container the TOL-480 note editor scrollbar look (thin, `--scrollbar-size`, `--scrollbar-thumb*` tokens, transparent track). That rule resets `scrollbar-width` and `scrollbar-color` to `auto` and draws the look through `::-webkit-scrollbar`: a standard `scrollbar-width`/`scrollbar-color` value makes WebKit ignore `::-webkit-scrollbar` and use native overlay scrollbars, which WebKitGTK (and macOS with "Show scroll bars: when scrolling") hide a few seconds after the last scroll. Radix scroll areas render their own scrollbar (`type="auto"`), which the same attribute reveals; their viewports are excluded from the native rule so they never get two scrollbars.
- WebKit (WebKitGTK and WKWebView) keeps an existing scrollbar's old look until its scroll container is rebuilt. When the setting changes, `applyScrollbarVisibility` sets `overflow: hidden !important` inline on every current scroll container for one synchronous layout pass and restores the previous inline style, so the change shows without a restart and without a painted flash. The same rebuild runs when the appearance (light, dark, hybrid, system) changes while the setting is on, because WebKit also keeps old scrollbar colours.
- WebKitGTK also skips painting the scrollbar of a container that starts to overflow after its first layout (note list rows and sidebar items load after start-up) and drops painted scrollbars after a window resize, until the container scrolls. While the setting is on, `watchScrollbarPaint` (`src/lib/scrollbarPaintWatcher.ts`) observes DOM additions and window resizes and, after they settle, rebuilds a scroll container once when it first overflows and every overflowing container after a resize.
- With Linux/Windows custom window chrome, a 6px resize edge covers the right window edge. While the setting is on, `.app` keeps 6px of right padding so a panel flush with that edge (AI panel, Inspector) keeps a grabbable scrollbar.
- On dark surfaces (dark mode and the hybrid dark sidebar) the resting thumb uses `--scrollbar-thumb-hover` and hover uses `--scrollbar-thumb-active`, because the resting `--scrollbar-thumb` token equals the dark editor background and the editor thumb would be invisible. Only the always-on rules change; the default editor scrollbar keeps its tokens.
- A panel-edge `ResizeHandle` (`data-panel-resize-handle="edge"`) overlaps the right 4px of the panel before it, which is where that panel's scrollbar sits. While the setting is on, the handle is shifted right by its own width (`transform`, so panel widths don't change) and the whole scrollbar can be grabbed.
- The note editor's whitespace drag-selection ignores mouse-downs on the scroll area's own vertical scrollbar, so dragging the note scrollbar never selects note text.

## Consequences

- With the setting off, every surface keeps the hidden-scrollbar look and the note editor keeps its TOL-480 scrollbar.
- With the setting on, any new overflow area gets a draggable scrollbar automatically; surface CSS that hides scrollbars is overridden by the attribute-scoped rule.
- Scrollbars use theme tokens, so light, dark and the hybrid dark sidebar each get matching colours.
- Pen or stylus input is not detected automatically.
