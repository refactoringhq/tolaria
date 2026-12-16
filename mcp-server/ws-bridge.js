#!/usr/bin/env node
/**
 * WebSocket bridge for Tolaria MCP tools.
 *
 * Exposes vault operations over WebSocket so the Tolaria app frontend
 * can invoke MCP tools in real-time without going through stdio.
 *
 * Port 9710: Tool bridge — Claude/AI clients call vault tools here.
 * Port 9711: UI bridge — Frontend listens for UI action broadcasts.
 *
 * Usage:
 *   VAULT_PATH=/path/to/vault WS_PORT=9710 WS_UI_PORT=9711 node ws-bridge.js
 *
 * Every client must send the token Tolaria created for this launch as the
 * `token` query parameter (see bridge-auth.js); clients without it are
 * rejected during the WebSocket handshake.
 *
 * Protocol (tool bridge):
 *   Client sends:  { "id": "req-1", "tool": "search_notes", "args": { "query": "test" } }
 *   Server sends:  { "id": "req-1", "result": { ... } }
 *   On error:      { "id": "req-1", "error": "message" }
 *
 * Protocol (UI bridge):
 *   Server broadcasts: { "type": "ui_action", "action": "open_note", "path": "..." }
 */
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'
import { BRIDGE_TOKEN_ENV, bridgeRequestToken, bridgeTokensMatch } from './bridge-auth.js'
import { createMcpToolService } from './tool-service.js'
import { attachVault, cloneVault } from './vault-lifecycle.js'

const WS_PORT = parseInt(process.env.WS_PORT || '9710', 10)
const WS_UI_PORT = parseInt(process.env.WS_UI_PORT || '9711', 10)
const LOOPBACK_HOST = 'localhost'
const BRIDGE_TOKEN = process.env[BRIDGE_TOKEN_ENV]?.trim() || null
const TRUSTED_UI_ORIGINS = new Set([
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
])

/** @type {WebSocketServer | null} */
let uiBridge = null
const UNKNOWN_TOOL = Symbol('unknown tool')

function broadcastUiAction(action, payload) {
  if (!uiBridge) return
  const msg = JSON.stringify({ type: 'ui_action', action, ...payload })
  for (const client of uiBridge.clients) {
    if (client.readyState === 1) client.send(msg)
  }
}

const toolService = createMcpToolService({ emitUiAction: broadcastUiAction, attachVault, cloneVault })

async function readNoteTool(args) {
  return toolService.readNote(args)
}

function uiOpenNoteTool(args) {
  toolService.openNoteInEditor(args)
  return { ok: true }
}

function uiOpenTabTool(args) {
  toolService.openNoteAsTab(args)
  return { ok: true }
}

async function createNoteTool(args = {}) {
  return { ok: true, ...(await toolService.createNote(args)) }
}

async function updateNoteTool(args = {}) {
  return { ok: true, ...(await toolService.updateNote(args)) }
}

async function appendToNoteTool(args = {}) {
  return { ok: true, ...(await toolService.appendToNote(args)) }
}

function highlightTool(args) {
  toolService.highlightEditor(args)
  return { ok: true }
}

function uiSetFilterTool(args) {
  toolService.setFilter(args)
  return { ok: true }
}

function refreshVaultTool(args) {
  toolService.refreshVault(args)
  return { ok: true }
}

function searchNotesTool(args) {
  return toolService.searchNotes(args)
}

function vaultContextTool(args) {
  return toolService.vaultContext(args)
}

function listVaultsTool() {
  return toolService.listVaults()
}

function attachVaultTool(args) {
  return toolService.attachVault(args)
}

function cloneVaultTool(args) {
  return toolService.cloneVault(args)
}

const TOOL_EXECUTORS = [
  ['open_note', readNoteTool],
  ['read_note', readNoteTool],
  ['create_note', createNoteTool],
  ['update_note', updateNoteTool],
  ['append_to_note', appendToNoteTool],
  ['search_notes', searchNotesTool],
  ['vault_context', vaultContextTool],
  ['list_vaults', listVaultsTool],
  ['attach_vault', attachVaultTool],
  ['clone_vault', cloneVaultTool],
  ['ui_open_note', uiOpenNoteTool],
  ['ui_open_tab', uiOpenTabTool],
  ['ui_highlight', highlightTool],
  ['highlight_editor', highlightTool],
  ['ui_set_filter', uiSetFilterTool],
  ['refresh_vault', refreshVaultTool],
]

function callToolHandler(tool, args) {
  const match = TOOL_EXECUTORS.find(([name]) => name === tool)
  if (!match) return UNKNOWN_TOOL
  return match[1](args)
}

async function handleMessage(data) {
  const msg = JSON.parse(data)
  const { id, tool, args } = msg

  try {
    const result = await callToolHandler(tool, args || {})
    if (result === UNKNOWN_TOOL) {
      return { id, error: `Unknown tool: ${tool}` }
    }
    return { id, result }
  } catch (err) {
    return { id, error: err.message }
  }
}

export function isLoopbackAddress(remoteAddress) {
  return remoteAddress === '127.0.0.1'
    || remoteAddress === '::1'
    || remoteAddress === '::ffff:127.0.0.1'
}

export function isTrustedUiOrigin(origin) {
  if (!origin) return true
  if (TRUSTED_UI_ORIGINS.has(origin)) return true
  return /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/u.test(origin)
}

const BRIDGE_REQUEST_CHECKS = [
  [request => isLoopbackAddress(request.remoteAddress), 'non-local client'],
  [
    request => request.bridgeType !== 'tool' || !request.origin,
    'browser origins are not allowed on the tool bridge',
  ],
  [request => request.bridgeType !== 'ui' || isTrustedUiOrigin(request.origin), 'untrusted UI origin'],
  [request => bridgeTokensMatch(request.expectedToken, request.token), 'missing or invalid bridge token'],
]

export function evaluateBridgeRequest(request) {
  const failed = BRIDGE_REQUEST_CHECKS.find(([passes]) => !passes(request))
  return failed ? { ok: false, reason: failed[1] } : { ok: true, reason: null }
}

function verifyBridgeRequest(bridgeType, expectedToken) {
  return (info, done) => {
    const verdict = evaluateBridgeRequest({
      bridgeType,
      origin: info.origin,
      remoteAddress: info.req.socket.remoteAddress,
      token: bridgeRequestToken(info.req.url),
      expectedToken,
    })

    if (!verdict.ok) {
      console.error(`[ws-bridge] Rejected ${bridgeType} bridge client: ${verdict.reason}`)
      done(false, 403, 'Forbidden')
      return
    }

    done(true)
  }
}

/**
 * Attempt to start the UI bridge WebSocket server.
 * Returns a Promise that resolves to the WebSocketServer or null if the port
 * is unavailable (e.g. another Tolaria instance owns it).
 */
export function startUiBridge(port = WS_UI_PORT, { token = BRIDGE_TOKEN } = {}) {
  return new Promise((resolve) => {
    const httpServer = createServer()

    httpServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`[ws-bridge] UI bridge port ${port} already in use, disabling bridge`)
      } else {
        console.error(`[ws-bridge] UI bridge error: ${err.message}`)
      }
      resolve(null)
    })

    httpServer.listen(port, LOOPBACK_HOST, () => {
      const wss = new WebSocketServer({
        server: httpServer,
        verifyClient: verifyBridgeRequest('ui', token),
      })
      wss.on('connection', (ws) => {
        console.error(`[ws-bridge] UI client connected on port ${port}`)
        // Relay: when a client sends a message, broadcast to all OTHER clients.
        // This allows the MCP stdio server (connected as a client) to reach the frontend.
        ws.on('message', (raw) => {
          for (const client of wss.clients) {
            if (client !== ws && client.readyState === 1) client.send(raw.toString())
          }
        })
      })
      uiBridge = wss
      console.error(`[ws-bridge] UI bridge listening on ws://localhost:${port}`)
      resolve(wss)
    })
  })
}

export function startBridge(port = WS_PORT, { token = BRIDGE_TOKEN } = {}) {
  const currentVaultPaths = toolService.activeVaultPaths()
  const wss = new WebSocketServer({
    port,
    host: LOOPBACK_HOST,
    verifyClient: verifyBridgeRequest('tool', token),
  })

  wss.on('connection', (ws) => {
    console.error(`[ws-bridge] Client connected (vaults: ${currentVaultPaths.join(', ')})`)

    ws.on('message', async (raw) => {
      try {
        const response = await handleMessage(raw.toString())
        ws.send(JSON.stringify(response))
      } catch (err) {
        ws.send(JSON.stringify({ error: `Parse error: ${err.message}` }))
      }
    })

    ws.on('close', () => console.error('[ws-bridge] Client disconnected'))
  })

  console.error(`[ws-bridge] Listening on ws://${LOOPBACK_HOST}:${port}`)
  return wss
}

// Tolaria keeps the bridge's stdin open for as long as it runs. End of input
// means the app is gone (even after a crash), so free the ports for the next launch.
function exitWhenTolariaCloses() {
  process.stdin.on('end', () => process.exit(0))
  process.stdin.resume()
}

// Run directly if invoked as main module
const isMain = process.argv[1]?.endsWith('ws-bridge.js')
if (isMain) {
  try {
    toolService.activeVaultPaths()
    if (!BRIDGE_TOKEN) throw new Error(`${BRIDGE_TOKEN_ENV} is required; Tolaria sets it when it starts the bridge`)
    exitWhenTolariaCloses()
    startUiBridge().then(() => startBridge())
  } catch (err) {
    console.error(`[ws-bridge] ${err.message}`)
    process.exit(1)
  }
}
