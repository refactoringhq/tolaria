---
type: ADR
id: "0358"
title: "The Windows and Linux main window starts without native decorations"
status: active
date: 2026-12-29
---

## Context

ADR 0079 gave Linux, and later Windows, a React-rendered title bar (`LinuxTitlebar`). The main window was still created with native decorations from `tauri.conf.json`, and `setup_custom_window_chrome()` removed them during app setup with `set_decorations(false)`. On Windows, removing the frame after the window exists can leave the old title bar area painted over the top of the webview: a user saw a black band at the top of the window with the menu row (Tolaria, File, Edit, View…) cut off underneath it (TOL-672). Detached note windows never had this problem because they are created with `decorations: false`.

## Decision

- `src-tauri/tauri.windows.conf.json` and `src-tauri/tauri.linux.conf.json` declare the main window with `decorations: false`, so the window is created without a native frame and nothing is changed at runtime. Tauri merges these files over `tauri.conf.json`, and the merge replaces the whole `app.windows` array, so each file repeats the shared window settings.
- `setup_custom_window_chrome()` and its runtime `set_decorations(false)` call are removed. This supersedes the "disables server-side decorations on Linux during app setup" bullet of ADR 0079; the rest of ADR 0079 stands.
- `src/utils/tauriWindowChromeConfig.test.ts` keeps the platform window equal to the shared window plus `decorations: false`, so a later change to `tauri.conf.json` fails the test until the platform files follow it.
- macOS keeps `tauri.conf.json`/`tauri.macos.conf.json` and its overlay title bar.

## Consequences

The Windows and Linux main window looks the same as before, but its first frame is already undecorated, matching detached note windows. A new main-window setting in `tauri.conf.json` has to be copied into the Windows and Linux files too; the config test says so.
