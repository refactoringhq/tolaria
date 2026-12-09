---
type: ADR
id: "0330"
title: "Commands can have their own macOS shortcut"
status: active
date: 2026-12-03
---

## Context

The shared command manifest gives each command one shortcut for every platform, with Command on macOS and Control elsewhere. Some of those keys already have a standard meaning on macOS, such as Cmd+E for Use Selection for Find.

## Decision

**A command in `appCommandManifest.json` can define a `macosShortcut`, which replaces its `shortcut` in the macOS app.** The renderer, the native menu and the shortcut labels all read it. Windows, Linux and the web build keep `shortcut`.

## Consequences

- A macOS shortcut can use Control and Option together with Command.
- The default shortcut does nothing on macOS once a command has an override, so the focused editor receives it.
- The web build keeps its own rules in `webShortcuts.ts`.
