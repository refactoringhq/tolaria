import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import url from 'node:url'
import childProcess from 'node:child_process'
import * as mcpClient from '@modelcontextprotocol/sdk/client/index.js'
import * as mcpStdio from '@modelcontextprotocol/sdk/client/stdio.js'
import WebSocket from 'ws'
import * as bridgeAuth from './bridge-auth.js'

const mkdtemp = fs.mkdtemp
const rm = fs.rm
const writeFile = fs.writeFile
const describe = test.describe
const it = test.it
const before = test.before
const after = test.after
const bridgeUrlWithToken = bridgeAuth.bridgeUrlWithToken

const TOKEN = 'test-bridge-token-0123456789abcdef'
const SERVER_DIR = path.dirname(url.fileURLToPath(import.meta.url))
const NO_MESSAGE_WAIT_MS = 300

let tmpDir
let toolBridge
let uiBridge
let toolUrl
let uiUrl

function bridgeUrl(server) {
  return `ws://localhost:${server.address().port}/`
}

function connect(url, options = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options)
    ws.once('open', () => resolve(ws))
    ws.once('unexpected-response', (_request, response) => {
      ws.terminate()
      reject(new Error(`rejected with HTTP ${response.statusCode}`))
    })
    ws.once('error', reject)
  })
}

function nextMessage(ws, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no message')), timeoutMs)
    ws.once('message', (raw) => {
      clearTimeout(timer)
      resolve(JSON.parse(raw.toString()))
    })
  })
}

function receivesNothing(ws) {
  return nextMessage(ws, NO_MESSAGE_WAIT_MS).then(() => false, () => true)
}

async function callTool(ws, tool, args) {
  const reply = nextMessage(ws)
  ws.send(JSON.stringify({ id: 'req-1', tool, args }))
  return reply
}

describe('MCP WebSocket bridge authentication', () => {
  before(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'tolaria-bridge-auth-'))
    await writeFile(path.join(tmpDir, 'welcome.md'), '# Welcome\n\nHello bridge.\n', 'utf-8')
    process.env.VAULT_PATH = tmpDir
    process.env.VAULT_PATHS = JSON.stringify([tmpDir])
    const bridge = await import('./ws-bridge.js')
    uiBridge = await bridge.startUiBridge(0, { token: TOKEN })
    toolBridge = bridge.startBridge(0, { token: TOKEN })
    await new Promise(resolve => toolBridge.once('listening', resolve))
    toolUrl = bridgeUrl(toolBridge)
    uiUrl = bridgeUrl(uiBridge)
  })

  after(async () => {
    for (const server of [toolBridge, uiBridge]) {
      for (const client of server?.clients ?? []) client.terminate()
      await new Promise(resolve => server ? server.close(resolve) : resolve())
    }
    uiBridge?.options.server?.close()
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('rejects a tool bridge client with no Origin and no token', async () => {
    await assert.rejects(connect(toolUrl), /HTTP 403/)
  })

  it('rejects a tool bridge client with a wrong token', async () => {
    await assert.rejects(connect(bridgeUrlWithToken(toolUrl, 'wrong-token')), /HTTP 403/)
  })

  it('runs tool calls for a client with the token Tolaria created', async () => {
    const ws = await connect(bridgeUrlWithToken(toolUrl, TOKEN))
    try {
      const reply = await callTool(ws, 'read_note', { path: 'welcome.md' })
      assert.equal(reply.error, undefined)
      assert.match(JSON.stringify(reply.result), /Hello bridge/)
    } finally {
      ws.close()
    }
  })

  it('rejects a localhost page on the UI bridge without the token, so the window gets no UI action', async () => {
    const windowClient = await connect(bridgeUrlWithToken(uiUrl, TOKEN), { origin: 'tauri://localhost' })
    try {
      await assert.rejects(connect(uiUrl, { origin: 'http://localhost:3000' }), /HTTP 403/)
      assert.equal(await receivesNothing(windowClient), true)
    } finally {
      windowClient.close()
    }
  })

  it('relays UI actions between the Tolaria window and the MCP server when both send the token', async () => {
    const windowClient = await connect(bridgeUrlWithToken(uiUrl, TOKEN), { origin: 'tauri://localhost' })
    const mcpClient = await connect(bridgeUrlWithToken(uiUrl, TOKEN))
    try {
      const received = nextMessage(windowClient)
      mcpClient.send(JSON.stringify({ type: 'ui_action', action: 'open_note', path: 'welcome.md' }))
      assert.deepEqual(await received, { type: 'ui_action', action: 'open_note', path: 'welcome.md' })
    } finally {
      mcpClient.close()
      windowClient.close()
    }
  })

  it('rejects a remote origin on both bridges, even with the token', async () => {
    const origin = 'https://evil.example'
    await assert.rejects(connect(bridgeUrlWithToken(toolUrl, TOKEN), { origin }), /HTTP 403/)
    await assert.rejects(connect(bridgeUrlWithToken(uiUrl, TOKEN), { origin }), /HTTP 403/)
  })

  it('lets the stdio MCP server reach the window with the token from Tolaria\'s token file', async () => {
    const tokenFile = path.join(tmpDir, 'mcp-bridge-token')
    await writeFile(tokenFile, `${TOKEN}\n`, { mode: 0o600 })
    const windowClient = await connect(bridgeUrlWithToken(uiUrl, TOKEN), { origin: 'tauri://localhost' })
    const client = new mcpClient.Client({ name: 'bridge-auth-test', version: '1.0.0' })
    await client.connect(new mcpStdio.StdioClientTransport({
      command: process.execPath,
      args: [path.join(SERVER_DIR, 'index.js')],
      env: {
        ...process.env,
        WS_UI_PORT: String(uiBridge.address().port),
        TOLARIA_BRIDGE_TOKEN_FILE: tokenFile,
        TOLARIA_BRIDGE_TOKEN: '',
      },
      stderr: 'ignore',
    }))
    try {
      const action = await openNoteUntilWindowReceives(client, windowClient)
      assert.equal(action.type, 'ui_action')
      assert.equal(action.path, path.join(tmpDir, 'welcome.md'))
    } finally {
      await client.close()
      windowClient.close()
    }
  })
})

function spawnBridge(env) {
  return childProcess.spawn(process.execPath, [path.join(SERVER_DIR, 'ws-bridge.js')], {
    env: { ...process.env, VAULT_PATH: tmpDir, VAULT_PATHS: '', WS_PORT: '0', WS_UI_PORT: '0', ...env },
    stdio: ['pipe', 'ignore', 'ignore'],
  })
}

function exitCode(child) {
  return new Promise(resolve => child.once('exit', code => resolve(code)))
}

describe('ws-bridge process', () => {
  before(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'tolaria-bridge-process-'))
  })

  after(async () => {
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('refuses to start without the token Tolaria passes in', async () => {
    const child = spawnBridge({ TOLARIA_BRIDGE_TOKEN: '' })
    assert.equal(await exitCode(child), 1)
  })

  it('exits when Tolaria goes away, so a crashed launch leaves no bridge holding the ports', async () => {
    const child = spawnBridge({ TOLARIA_BRIDGE_TOKEN: TOKEN })
    const exited = exitCode(child)
    await new Promise(resolve => setTimeout(resolve, 300))
    child.stdin.end()
    assert.equal(await exited, 0)
  })
})

async function openNoteUntilWindowReceives(client, windowClient) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const received = nextMessage(windowClient, 250).catch(() => null)
    await client.callTool({ name: 'open_note', arguments: { path: 'welcome.md' } })
    const message = await received
    if (message) return message
  }
  throw new Error('the Tolaria window never received a UI action')
}
