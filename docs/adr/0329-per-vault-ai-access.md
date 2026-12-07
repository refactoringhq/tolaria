---
type: ADR
id: "0329"
title: "Per-vault AI access"
status: active
date: 2026-12-07
---

## Context

ADR 0119 made the MCP server follow Tolaria's mounted workspace set: an MCP client sees the active vault and every vault not marked `mounted: false`. In-app AI agents and direct model targets receive the same set from the renderer, and the MCP bridge is synced to it. The only way to keep a vault away from AI was to unmount it, which also removes it from the app.

Users who keep personal and work vaults open together need the opposite: keep a vault open in Tolaria while no AI agent, local model, or connected MCP client can read or change it. The renderer cannot be the only gate, because the MCP server reads `vaults.json` directly and Rust accepted whatever vault list the renderer sent.

## Decision

**Each registered vault carries an AI access level in `vaults.json`, enforced by every layer that hands vaults to AI.**

- `VaultEntry` gains an optional `aiAccess` key. `"off"` keeps the vault away from AI. A missing value means shared, the behavior before this ADR, so existing registries are unchanged.
- The Node MCP server drops off vaults when it resolves vaults from `vaults.json`, including `active_vault`. It also filters env-supplied `VAULT_PATH`/`VAULT_PATHS` against the registry and refuses to start tools when every requested vault is off.
- Rust re-reads the registry for every AI agent run and direct model run. A run whose primary vault is off is refused with a clear error, and off vaults are removed from the run's extra vault paths. The MCP bridge sync and the startup bridge selection apply the same filter; when the requested primary vault is off, the first allowed vault replaces it, and the bridge stops when none remains. A registry that cannot be read blocks AI instead of exposing every vault.
- The renderer derives `aiVaultPaths` (writable vaults minus off vaults) for AI requests and the bridge, and shows a blocked readiness state (`vault_ai_off`) in the AI panel when the active vault is off.
- Settings → AI Agents → Vault access lists every registered vault with a switch, independent of multi-vault mode, because MCP clients can reach registered vaults even when only one vault is shown in the app.

A third level, isolated (AI may work inside the vault but sees only that vault), is reserved for a follow-up and will use the same key.

## Options considered

- **Per-vault level in `vaults.json`, enforced in Node, Rust, and the renderer** (chosen): one source of truth that Rust and the MCP server already read, with defense in depth against a renderer that sends an off vault.
- **Store the flag in per-vault `VaultConfig` (localStorage)**: matches ADR 0092's permission mode, but neither Rust nor the MCP server can read it, so outside MCP clients would ignore it.
- **Reuse `mounted: false`**: no new field, but it hides the vault from the app, which is the problem users are trying to avoid.
- **Renderer-only filtering**: smallest change, but Rust trusted renderer paths and external MCP clients never pass through the renderer.

## Consequences

- AI access is an installation-local choice, like other `vaults.json` metadata; it does not travel with the vault through git.
- `attach_vault` cannot re-expose an off vault, because it already refuses paths that are registered.
- The detached AI workspace window does not yet show the blocked state; Rust still refuses its runs with the same error.
- Adapters that persist MCP config inside the vault (Kiro, Antigravity) no longer write off vaults' paths there, because they receive the filtered list.
