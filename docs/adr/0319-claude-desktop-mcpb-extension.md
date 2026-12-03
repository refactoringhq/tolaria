---
type: ADR
id: "0319"
title: "Claude Desktop integration through a generated MCP Bundle"
status: proposed
date: 2026-12-03
platform: desktop
---

## Context

Tolaria registers its MCP server in the config files of locally installed
agent tools (ADR-0119, ADR-0120). Claude Desktop does not read those files: it
installs local servers as desktop extensions (MCP Bundles, `.mcpb`, a zip with
a `manifest.json`) and starts them itself, at install time and at each launch.
An extension installed in Claude Desktop is available both in normal
conversations and in Cowork tasks launched from Claude Desktop; the server
keeps running on the user's machine even when Cowork runs in its VM.

## Decision

**Tolaria generates a `.mcpb` on demand and opens it with the OS, so Claude Desktop shows its own install confirmation.**

- The bundle holds only `manifest.json` and an icon. It is built in memory
  (`zip`, stored entries) so it embeds the right local path, written to a
  per-user Tolaria cache folder (`<cache>/tolaria/claude-desktop/`, mode 0700 on
  Unix) through a randomly named, exclusively created file renamed over the
  previous bundle (never the shared temp directory, never following symlinks), and opened with `open` (macOS) or `explorer` (Windows).
- The manifest uses `server.type: "node"` with an absolute `entry_point` and
  `mcp_config.args` pointing at the app's own `mcp-server/index.js`
  (`WS_UI_PORT=9711`, vault-neutral like ADR-0119). Claude Desktop accepts an
  entry point outside the bundle ("all requirements satisfied") and runs it
  with its built-in Node.js, so the extension needs no system Node.js or Bun and
  keeps following Tolaria updates without reinstalling. This relies on behaviour
  the MCPB spec does not document.
- `author.name` (`Tolaria`) and `name` (`tolaria`) are frozen: Claude Desktop
  derives the local extension id `local.mcpb.tolaria.tolaria` from them.
- Status (`not installed`, `installed`, `disabled`) is read from Claude
  Desktop's `extensions-installations.json` and `Claude Extensions Settings/`.
  These files are internal; reads are tolerant and only drive a label.
- The feature is macOS and Windows only; the UI section is hidden elsewhere.
- Bundles are not signed. Claude Desktop shows its unverified-developer
  warning at install. Signing with `mcpb sign` is a follow-up.

## Options considered

- **Generated `node`-type bundle pointing at the app's `index.js`** (chosen): no runtime prerequisite, follows app updates, tiny bundle. Depends on undocumented acceptance of an external entry point.
- **`binary`-type bundle running the runtime resolved by `find_mcp_runtime`**: also follows updates, but hardcodes a Node path that breaks when the user changes Node versions.
- **Bundle embedding a copy of the bundled `index.js`**: spec-conformant, but frozen at install time and stale after Tolaria updates.
- **Editing `claude_desktop_config.json`**: unsupported for new installs and bypasses Claude Desktop's confirmation.

## Consequences

- Claude Desktop users get Tolaria tools in conversations and Cowork in a few clicks, with Claude Desktop's own consent step.
- Works only from the Claude Desktop app: not claude.ai on the web, not Cowork without Desktop. Managed machines can disable extensions through Claude Desktop's `isDesktopExtensionEnabled` policy.
- If Tolaria moves or is uninstalled, the extension fails to start until the app is back at the same path; reinstalling from Tolaria refreshes it.
- Tools keep their existing `readOnlyHint`/`destructiveHint` annotations, which Claude Desktop uses to group read-only tools.
