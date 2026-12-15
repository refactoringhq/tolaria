---
type: ADR
id: "0335"
title: "MCP vault lifecycle is limited to user-allowed roots and public https/ssh remotes"
status: active
date: 2026-12-15
Platform: desktop
---

## Context

ADR-0175 added the `attach_vault` and `clone_vault` MCP tools. A security report (TOL-580) showed that `clone_vault` passed any `remoteUrl` to `git clone`: `file://` URLs and local paths copied any local repository into a new vault, and `http://127.0.0.1`, `169.254.169.254` or `10.x` URLs made the computer send requests to local services (SSRF). Both tools also accepted any absolute folder. A local process can reach these tools through the tool bridge on port 9710 without a token. Luca decided on an allowed-roots list with no approval prompt.

## Decision

**Attach and clone only inside folders the user allows.** The desktop app stores the list as `mcp_allowed_roots` in `settings.json`, edited in Settings > AI Agents ("Folders AI clients can use"). No MCP tool writes it. The MCP server reads it on every call (`mcp-server/vault-allowed-roots.js`). With no roots set, the only root is `~/Documents`, so the default fails closed for every other folder. Paths are compared after resolving symlinks in the longest existing part of the path, so a symlinked parent cannot point outside a root; the clone then works on the resolved path. The check runs before any folder is created or Git starts. Clone re-resolves the destination's parent right after creating it and again just before moving the finished clone into place, stops if a symlink was swapped in meanwhile, and after the move checks the clone really sits at the destination, deleting it otherwise.

**Clone only https or ssh remotes on public hosts** (`mcp-server/clone-remote-policy.js`). Accepted forms are `https://`, `ssh://` and scp-style `user@host:path`. Local paths, `file://`, `http://`, `<transport>::` helpers (such as `ext::`), option-like values and values with whitespace or backslashes are rejected. The host is normalized with the WHATWG URL parser (so `0x7f.1` and `2130706433` become `127.0.0.1`), single-label names and `localhost`, `.local`, `.internal`, `.lan`, `.home.arpa` names are rejected, and every address the name resolves to must be outside loopback, private, link-local, CGNAT, multicast, documentation and IPv6 mapped/translated ranges. Git then runs with `GIT_ALLOW_PROTOCOL=https:ssh` and `http.followRedirects=false`, so a redirect cannot lead it to an address the check never saw. Git is also pinned to the checked address: `http.curloptResolve` for https and `ssh -o HostName=<address> -o HostKeyAlias=<host>` for ssh, so a second DNS answer cannot send it elsewhere (DNS rebinding).

## Alternatives considered

- **A per-call approval prompt in the desktop app**: Luca chose the allowed-roots list with no prompt; prompts also cannot work when the app is closed.
- **Allow every folder already registered as a vault**: would let a client attach any folder that was ever registered, and does not answer where a new clone may go.
- **Allow plain `http://` remotes on public hosts**: rarely needed and sends credentials in clear text; https and ssh cover hosted Git services.

## Consequences

- MCP clients that attached or cloned outside `~/Documents` now get a clear error naming Settings > AI Agents until the user adds a root.
- A hosted repository that was renamed and answers with an HTTP redirect cannot be cloned through MCP; the client must use the new URL.
- Git older than 2.37 ignores `http.curloptResolve`, so MCP refuses https clones of named hosts there (fail closed) and asks for a Git update or an ssh remote. The ssh pin overrides a user's `GIT_SSH_COMMAND` and any `HostName` in their ssh config for that host during an MCP clone.
- The parent re-checks narrow, but do not fully close, a filesystem race by a local process that can already write inside an allowed root as the same user (and so needs no MCP tool to write anywhere). Node has no portable `openat`/`renameat`, so descriptor-relative operations are out of reach.
- Amends ADR-0175, which stays active for registry behaviour.
