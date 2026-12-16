---
type: ADR
id: "0337"
title: "Android phone Back moves up one screen through one workspace listener"
status: active
date: 2026-12-16
Platform: mobile
---

## Context

On Android phones the system Back button (and the Back gesture) left the app from any screen, because nothing in the phone workspace handled `hardwareBackPress`. Users expect Back to undo the last step: close a sheet, leave Properties, return to the note that linked here, return to the note list. TOL-570 asked for that, building on contributor pull requests refactoringhq/tolaria#1392 and refactoringhq/tolaria#1399.

The phone workspace is not a navigation stack. The sidebar, note list, editor and Properties sit in fixed slots on one panel rail ([ADR 0244](0244-continuous-native-phone-panel-rail.md)), and the current panel is a single `PhoneWorkspaceState`. Sheets and dialogs register on the mobile dismissal stack ([ADR 0231](0231-mobile-modal-keyboard-dismissal.md)), which already decides which one Escape closes. Wikilink history lived inside the editor screen, so nothing outside it could step back through followed links. Browser back on the web phone layout is a separate, URL-driven mechanism ([ADR 0286](0286-web-phone-layout-as-a-url-driven-pane-stack.md)) and does not apply to the native app.

## Decision

**One Back listener for the phone workspace.** On Android phones, `usePhoneAndroidBack` (`apps/mobile/src/screens/usePhoneAndroidBack.ts`) registers a single `hardwareBackPress` listener when the workspace mounts. It reads the current panel and wikilink history from a ref updated on every render, so it never re-registers and always sees the latest state. On other platforms it registers nothing. The tablet workspace does not use it.

**A pure function decides each press.** `phoneBackStep` (`apps/mobile/src/screens/phoneBackNavigation.ts`) maps the state to one step, in this order:

1. If a sheet or dialog is open on the `useMobileModalDismiss` stack, close only the top one (the same entry Escape would close).
2. Properties → editor.
3. Editor → the previous note in the wikilink history, or the note list when the history is empty.
4. Sidebar → note list.
5. Note list → return `false`, so Android exits the app as usual.

Back never opens the sidebar.

**Later listeners stay on top.** React Native calls the most recently added `hardwareBackPress` listener first. A sheet or screen that registers its own listener after the workspace mounts handles Back before this one; the workspace listener only runs when they return `false`.

**Wikilink history belongs to the phone workspace.** `usePhoneWikilinkHistory` holds the list of notes left by following a wikilink at workspace level, so both the editor header and the Back listener read it. On Android the history resets when the note list shows, because from there Back exits and an old trail would be stale on the next note opened.

**The header matches Back.** TOL-570 gave the Android phone editor header a back arrow that always showed and ran the same action as Back. TOL-583 then gave both phone platforms a note-list button on the left of the header (the same action as Back from the editor with no history), so the back arrow now appears only after a followed wikilink, on both iOS and Android, and walks the same history Back does.

## Alternatives considered

- **One Back handler per screen** (editor, Properties, sidebar each register while focused): the panels on the rail stay mounted and painted when inactive, so "focused" would need extra tracking, and several listeners could each handle one press, stepping more than one level. The ordering would depend on mount order rather than one explicit rule, and it would not be testable without rendering.
- **A native stack navigator with predictive back** (React Navigation native stack, Android 14 predictive back animation): it would replace the panel rail and its gesture model from ADR 0244, put the sidebar and Properties into a stack they are not, and duplicate the editor across routes. The cost and the behavior change to swipe navigation are not justified for Back alone. It can be revisited if predictive back becomes a product requirement.
- **Let Back keep exiting the app**: simplest, but loses the user's place and unsaved navigation context with one press, against Android conventions.

## Consequences

- Back order is defined in one pure function with unit tests; changing it means changing `phoneBackStep` and its tests, not hunting through screens.
- New sheets and dialogs must register on the `useMobileModalDismiss` stack (already required by ADR 0231) to be closed by Back. A component that needs custom Back handling registers its own `hardwareBackPress` listener, which runs before the workspace one.
- There is no predictive back animation; Back switches panels with the existing rail transition.
- The tablet workspace keeps the default Android Back behavior until it gets its own decision.
- iOS behavior is unchanged except that wikilink history now lives at workspace level.
