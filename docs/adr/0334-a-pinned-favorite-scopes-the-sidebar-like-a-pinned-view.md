---
type: ADR
id: "0334"
title: "A pinned favorite scopes the sidebar like a pinned view"
status: active
date: 2026-12-14
Platform: desktop
---

## Context

Desktop can pin one saved View per vault (TOL-473, TOL-516, TOL-533). The pin lives in local app storage, keyed by vault, and scopes the sidebar sections and their counts to the View's matching notes. Luca asked for the same effect from a favorite note (TOL-572), with the scope defined as "the favorite and all the notes it links to with its relationships".

## Decision

**One pinned item per vault, either a saved View or a favorite note.** `usePinnedSavedView()` keeps a single pinned identity under the existing `tolaria:pinned-saved-view:<vault>` key. A View is stored as `{ filename, rootPath }` (unchanged, including the legacy plain-filename form); a favorite is stored as `{ favoritePath }`. Pinning either replaces the other, and Unpin clears whichever is pinned. The hook exposes `pinnedView`, `pinnedFavorite` and `isPinned`; every scoped surface (sidebar sections, folders, Inbox count, Changes, Pulse) reads `isPinned`, so a favorite scopes exactly where a View does.

**The scope of a pinned favorite is the note plus the notes its relationship fields resolve to** (`src/utils/pinnedFavoriteScope.ts`). The `Type` relationship, body wikilinks and backlinks are not part of the scope. A favorite that is no longer a favorite, archived or missing stops scoping, as a missing View does.

**The pinned row is shared.** `SidebarPinnedSlot` renders the pinned View or favorite with the same row, filled icon in the item's color, and pin-to-X unpin control. A favorite is pinned from its right-click menu in Favorites. The Favorites section keeps listing every favorite of the vault while something is pinned, so another favorite can always be pinned, as the Views section always lists every View.

## Alternatives considered

- **A separate storage key for a pinned favorite**: two keys could both be set, which breaks the one-pinned-item rule and needs reconciliation on load.
- **Include backlinks or body links in the scope**: broader, but not what was asked; the card limits the scope to relationship links.
- **Scope the Favorites section too**: hides the other favorites, so a favorite outside the current scope could not be pinned without unpinning first.

## Consequences

- Search, quick open and Neighborhood still use the whole vault while a favorite is pinned.
- New notes created while a favorite is pinned get no type or properties from the pin.
- The pin remains device-local; it does not change the note or its frontmatter.
