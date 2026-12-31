---
type: ADR
id: "0341"
title: "Android note-row full swipes leave a selection window for revealed actions"
status: active
date: 2026-12-24
---

## Context

The mobile note row reveals Star, Delete and Archive actions in a 216-pixel
tray. With the shared 68% full-swipe threshold, a typical Android phone can
cross the Archive commit threshold almost immediately after revealing the
tray, leaving too little distance to select a secondary action.

## Decision

**Android commits a full swipe only after 90% of the measured row width; iOS
retains its 68% threshold.** This leaves a usable selection window after the
Android action tray is exposed while preserving full-swipe Archive behavior.

## Options considered

- **Android-only 90% threshold** (chosen): keeps the platform-specific fix
  scoped to the reported behavior and leaves iOS gestures unchanged.
- **Raise the shared threshold**: would alter the established iOS gesture
  behavior without evidence that iOS needs the change.
- **Remove full-swipe Archive**: would discard an existing interaction rather
  than make the explicit actions reachable.

## Consequences

Android users need a longer drag to trigger Archive. Star and Delete remain
available after the action tray is revealed, and Delete still requires an
explicit button press. iOS keeps the 68% threshold from ADR 0211.
