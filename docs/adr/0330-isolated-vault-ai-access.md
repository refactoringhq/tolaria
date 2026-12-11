---
type: ADR
id: "0330"
title: "Isolated vault AI access"
status: active
date: 2026-12-08
---

## Context

ADR 0329 added a per-vault AI access level in `vaults.json` with two values: shared (the default) and off. It reserved a third level for vaults that should work with AI on their own without being mixed with other vaults, the request behind "vault isolation": a client vault, a research vault, or a work vault that AI may help with, as long as an AI started there cannot reach the user's other vaults and an AI started elsewhere cannot reach it.

## Decision

**`aiAccess: "isolated"` scopes AI to the vault it was started in.**

- An AI run (CLI agent or direct model) whose primary vault is isolated receives only that vault: Rust's `AiVaultScope::run_vault_paths` replaces the requested vault list with the primary vault, so `VAULT_PATHS` and adapter MCP configs carry only that vault.
- A run whose primary vault is shared drops isolated vaults along with off vaults.
- Isolated vaults are never served by the MCP WebSocket bridge, and the Node MCP server leaves them out of the registry set (`vaults.json` without env paths), so external MCP clients do not see them. When env paths are supplied, an isolated first (primary) path limits the set to that vault, and isolated extras are dropped otherwise.
- The renderer keeps `aiVaultPaths` to shared vaults and passes `[vault]` when the AI panel runs in an isolated vault (`aiVaultPathsForRun`). The context snapshot Tolaria adds to the prompt (open tabs, note list, linked notes and vault summary) is limited to the run's vaults, so titles from other vaults do not reach the prompt.
- Settings → AI Agents → Vault access becomes a Shared / Isolated / Off choice per vault. `vault_ai_access_changed` reports the chosen level only.

Off keeps its meaning from ADR 0329: no AI in or from that vault.

## Options considered

- **A third value of the same key, enforced in the same three layers** (chosen): no new storage or migration, and every place that already reads `aiAccess` learns one more value.
- **A per-vault list of vaults it may share with**: more flexible, but much harder to explain and to show in Settings, and no request asked for it.
- **Isolation as a property of the AI conversation instead of the vault**: would leave MCP clients and other vaults' agents free to reach the vault.

## Consequences

- External MCP clients configured without `VAULT_PATH` cannot reach an isolated vault. A user who points an MCP client at an isolated vault with `VAULT_PATH` gets that vault alone.
- Text the user deliberately places in a prompt (pasted text, or a `[[note]]` from another vault typed into the composer) is still sent; isolation covers what Tolaria adds on its own.
- Scoping the context snapshot to the run's vaults also applies to shared runs, so off and isolated vaults' note titles no longer reach prompts started in other vaults.
- The detached AI workspace window keeps the limitation noted in ADR 0329: Rust still applies the scope to its runs.
