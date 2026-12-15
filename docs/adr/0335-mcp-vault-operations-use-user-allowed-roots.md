# 0335. MCP vault operations use user allowed roots

Status: accepted

Date: 2026-12-15

Supersedes: ADR-0175

## Context

`attach_vault` and `clone_vault` could register arbitrary readable folders. The same MCP session could then read notes from those folders, including when a local process connected to the tool bridge without a browser Origin header.

## Decision

Tolaria stores a user-managed list of allowed folder roots in the installation-local `mcp-allowed-roots.json` app configuration file. Settings → Workspaces can add and remove roots. MCP clients cannot change this list, and Tolaria does not prompt for approval during an MCP call.

The MCP server resolves each attach or clone destination to its real path and accepts it only when that path is equal to or nested under a configured root. Clone checks the destination parent before running Git and checks the final real path before registration. An empty or missing list denies all attach and clone operations.

## Consequences

Users explicitly opt in to locations where MCP may register vaults. Symlinks and traversal paths cannot expand that access beyond the configured roots. Existing registered vaults remain readable through the active-vault set; the roots constrain new MCP registrations.
