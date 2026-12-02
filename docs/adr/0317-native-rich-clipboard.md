---
type: ADR
id: "0317"
title: "Native desktop rich clipboard writes HTML and plain text"
status: active
date: 2026-12-02
---

## Context

The rich editor must copy selected note text and attachment images so other apps can paste both. Browser clipboard serialization in the Linux WebKitGTK app did not preserve the portable image payload, and the nested `execCommand("copy")` call returned false in the live Linux runner. Desktop support must cover Linux, macOS, and Windows.

## Decision

**Write selected rich content through a native cross-platform clipboard API with both HTML and plain-text formats. Keep the native clipboard context alive for the lifetime of the app so selection-based backends can serve the content after the copy command returns.**

## Options considered

- **`clipboard-rs` native clipboard context (chosen):** supports HTML and text formats on Linux/X11, macOS, and Windows; one consistent command; the Linux Wayland backend is enabled. The context remains in a static mutex because X11 serves clipboard contents on demand.
- Browser nested `execCommand("copy")`: preserves browser selection serialization when it works, but WebKitGTK returned false in the live Linux runner.
- Platform-specific clipboard shell scripts: available text commands already exist, but HTML formats require different native handling and custom format details on each desktop OS.

## Consequences

The desktop app gains a small clipboard dependency and a registered Tauri command that accepts only the HTML and plain-text payloads prepared by the editor. Rich copy is a native desktop action; mobile keeps its explicit unsupported command. Clipboard writes are asynchronous from the editor event and use the user-triggered Copy operation. The native backend requires real paste QA on Linux and separate owner QA on macOS and Windows.

Re-evaluate if the dependency no longer supports all desktop targets, if clipboard format interoperability regresses, or if Tolaria replaces the desktop shell.
