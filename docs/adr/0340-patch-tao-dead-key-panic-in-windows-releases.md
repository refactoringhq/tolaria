---
type: ADR
id: "0340"
title: "Patch tao's dead-key panic in Windows releases and upload Windows debug symbols"
status: active
date: 2026-12-22
---

## Context

Tolaria 2026.12.4 crashed on Windows with `called Option::unwrap() on a None value` during a window system command (`DefWindowProcW` → `OnDwpSysCommand`, TOL-607). The panic is in tao 0.35's Windows key handler (`src/platform_impl/windows/keyboard.rs`, `KeyEventBuilder::process_message`): the `WM_DEADCHAR` / `WM_SYSDEADCHAR` arm finishes the pending key with `self.event_info.take().unwrap()`. The modal loop of a system command (moving, sizing, the window menu) can swallow the key-down and still dispatch the dead char, so `event_info` is `None`. tao catches the panic and re-raises it from the event loop, which ends the app. Upstream tao replaced the `unwrap()` with a `let … else` on its `dev` branch after 0.38.0; no tao release has it, and Tauri 2.11 depends on tao 0.35. The Sentry event had no file or function names because no release uploaded Windows debug symbols.

## Decision

- Before `pnpm tauri build`, the Windows release job runs `scripts/patch-tao-windows-dead-keys.mjs`. It downloads the tao version locked in `src-tauri/Cargo.lock` from crates.io, checks its sha256 against the lockfile, replaces that one `unwrap()` with upstream's `let … else` (the dead char is ignored when there is no pending key) and points Cargo at the patched copy with `[patch.crates-io]` in `src-tauri/.cargo/config.toml`. The patch is not checked in.
- The script refuses to guess: if tao already has the guard it does nothing; if the dead-char code changed in any other way, the release build fails and asks for the patch to be updated.
- Build the Windows release with `CARGO_PROFILE_RELEASE_DEBUG=line-tables-only` and upload `tolaria.exe` and `tolaria.pdb` to Sentry after the build with `scripts/upload-windows-debug-symbols.mjs` (`sentry-cli debug-files upload --wait`). The project defaults to `javascript-react`, where desktop crashes land; `SENTRY_DESKTOP_PROJECT` overrides it. Without `SENTRY_AUTH_TOKEN` the upload is skipped; a missing PDB or a failed upload fails the job.

## Alternatives considered

- **Vendor tao in the repository**, as `vendor/wry` is. Rejected: about 120 third-party files would enter the CodeScene and Codacy scope and pull the project scores below their floors.
- **Put a Tolaria window procedure in front of tao that drops unpaired dead chars.** Rejected: it re-implements tao's key bookkeeping, replaces every window's procedure, and needs `unsafe` Win32 calls that the Codacy gate rejects. It was built, tested and dropped.
- **Catch the panic.** Not possible from Tolaria: tao catches it inside its window procedure and resumes it later from the event loop.
- **Upgrade Tauri/tao.** No release of either has the fix yet.

## Consequences

Windows release builds no longer crash on an unpaired dead key. `pnpm tauri dev` and local Windows builds keep the unpatched tao. When Tauri moves to a tao with the fix, the script reports "no patch needed"; then remove it from the release job. Windows native crashes in Sentry show file, function and line once a release has uploaded its symbols; the line tables live only in the PDB, so the installer does not grow.
