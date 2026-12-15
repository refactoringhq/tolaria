---
type: ADR
id: "0336"
title: "The local MCP WebSocket bridges require a per-launch token"
status: active
date: 2026-12-15
Platform: desktop
---

## Context

`mcp-server/ws-bridge.js` runs two loopback WebSocket servers: the tool bridge on port 9710 (vault tools such as `read_note`, `update_note`, `attach_vault`, `clone_vault`) and the UI bridge on port 9711 (UI actions such as `open_note`, relayed from the stdio MCP server to the Tolaria window). A security report (TOL-581) showed they only checked the remote address and the Origin header. Any local process that sent no Origin could call every tool on 9710, including processes of other users on the same computer, and any page served from `http://localhost:<port>` could send UI actions to the window through 9711. Remote pages and DNS rebinding were already blocked by the Origin check.

## Decision

**Every bridge client must present a random token that Tolaria creates on each launch.**

- `src-tauri/src/mcp/bridge_token.rs` creates a 256-bit hex token once per app process and passes it to `ws-bridge.js` as `TOLARIA_BRIDGE_TOKEN`. The bridge rejects every handshake (HTTP 403) whose `token` query parameter does not match, compared in constant time, on both ports; without a configured token it rejects everyone. The loopback and Origin checks stay in place before the token check.
- The Tolaria window gets the token through the `get_mcp_bridge_token` command (`src/lib/mcpBridgeToken.ts`) and connects to `ws://localhost:9711/?token=…`.
- External stdio MCP servers (`mcp-server/index.js`, started by Claude Code, Codex, Cursor and the other clients the user set up) read the token from `mcp-bridge-token` in Tolaria's config folder (`<config>/com.tolaria.app/`, or the dev namespace when `TOLARIA_APP_CONFIG_NAMESPACE` names it) on every connect attempt. The app writes that file with mode `0600` (atomic replace) before each bridge start. `TOLARIA_BRIDGE_TOKEN_FILE` overrides the path for tests and custom setups. Durable MCP config entries do not change and contain no secret.

## Alternatives considered

- **Token in the durable MCP config entries**: the entries live in third-party config files and would need rewriting on every launch; a static token would never rotate.
- **A fixed token stored once in settings**: never rotates, and leaks permanently if copied.
- **Header or subprotocol transport**: browsers cannot set headers on `WebSocket`, and a subprotocol needs echoing logic on both sides; a query parameter works for the webview and Node clients alike on a loopback-only socket.
- **Unix domain sockets / named pipes**: would give OS-level permissions but the webview cannot open them.

## Consequences

- Processes of other users cannot read the token file, so they cannot use either bridge. Processes of the same user can read it, as they can already read the vault directly; the boundary is the user account.
- Local web pages (any `http://localhost:<port>` origin) can no longer send UI actions or receive relayed ones without the token.
- The bridge exits when its stdin pipe from Tolaria closes, so a crashed launch cannot leave a bridge holding the ports with an old token.
- A dev build and the installed app write separate token files (different config namespaces) but share the ports; whichever starts second has no working UI bridge, as before.
- Running `node mcp-server/ws-bridge.js` by hand now requires `TOLARIA_BRIDGE_TOKEN`, and hand-written clients of port 9710 must send the token read from the token file.
- A stdio MCP server started before Tolaria keeps retrying every three seconds and picks up the new token once the app writes it.
