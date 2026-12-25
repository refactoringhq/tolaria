---
type: ADR
id: "0342"
title: "Develop a standalone Swift iPhone and iPad client against the existing vault format"
status: proposed
Platform: mobile
---

## Context

The iPhone prototype explores native navigation, an editable reading surface and a contextual inspector. The shipping mobile client also owns vault discovery, durable writes, provider reconciliation, Git, recovery and platform integrations. The new target must preserve those behaviors before replacing the installed client.

## Decision

Develop a standalone SwiftUI application under `apps/ios` on the native UI branch. Keep a distinct development bundle identifier and retain the React Native client as the behavioral reference during validation. Document acceptance criteria in the [capability map](../../apps/ios/Parity/README.md).

Use a scene-level workspace with one editing session per open document. Keep view presentation, file ownership and serialization separate. Compact navigation uses a system stack and a sheet for properties. Regular iPad windows use an adaptive split view. The inspector belongs to the enclosing split view so that presenting its tools cannot replace editor navigation.

Use a UIKit text view with TextKit for input. Preserve Markdown as the editable source and style its ranges. Parse the YAML header separately. Reject unsafe edits of malformed or ambiguous properties and keep raw repair available. Require an exact disk read before editing. Compare the saved bytes when publishing, keep the newest draft on a failed or late write and drain editing before workspace replacement.

Compile the Swift file helpers already used by the mobile module, excluding the Expo bridge. Reuse the bundled starter manifest, bookmark state, relative catalog paths, shared localization catalogs and text and entry recovery journals. Keep credentials and local files outside application telemetry.

## Consequences

The independent Swift package permits native command, metadata and persistence tests on a Mac. The app still needs simulator and physical device checks for keyboard, navigation, gestures, provider access, authentication and background behavior. Tablet windows can change size without replacing the editing session. Native executables require a signed binary to deliver changes. Expo update channels cannot replace Swift executable code. Existing deployment automation continues to serve the shipping client until the native build and migration are separately approved.

## References

[Native chrome](0299-mobile-native-platform-chrome.md), [write coordination](0300-optimistic-mobile-workspace-writes-with-per-path-locks-and-rollback.md), [disk-authoritative editing](0285-mobile-disk-authoritative-note-editing-and-index-reconciliation.md), [Apple inspector presentation](https://developer.apple.com/videos/play/wwdc2023/10161/).
