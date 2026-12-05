// Starts the real Tolaria Linux app under Xvfb through tauri-driver (WebKitWebDriver) for the
// Linux render latency gate (TOL-512). Input goes through real X11 events (xdotool) so key
// presses and wheel ticks travel GTK -> WebKitGTK -> DOM like a user's would.
import { execFileSync, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { ensureDir, makeTempDir, openLog, pathExists, readText, writeFile } from './linux-render-perf-files.ts'

const SECRET_ENV = /TOKEN|_PAT|API_KEY|SECRET|PASSWORD/
const SESSION_ENV_DROP = ['WAYLAND_DISPLAY', 'XDG_SESSION_TYPE', 'APPIMAGE', 'APPDIR']
// The app's deep-link setup runs update-desktop-database and xdg-mime and panics without them.
const REQUIRED_TOOLS = ['Xvfb', 'xdotool', 'tauri-driver', 'WebKitWebDriver', 'update-desktop-database', 'xdg-mime']
const LOG_TAIL_LINES = 25

export function missingTools(isInstalled) {
  return REQUIRED_TOOLS.filter(tool => !isInstalled(tool))
}

// The app's own output lands in the driver log, so a launch that never answers shows why.
export function launchFailure(error, log) {
  const tail = log.trim().split('\n').slice(-LOG_TAIL_LINES).join('\n')
  return new Error(tail ? `${error.message}\n${tail}` : error.message, { cause: error })
}

function readLog(logPath) {
  return pathExists({ target: logPath }) ? readText({ file: logPath }) : ''
}

export function appEnvironment({ baseEnv, display, xdgRoot, scenario }) {
  const env = Object.fromEntries(Object.entries(baseEnv)
    .filter(([key]) => !SECRET_ENV.test(key) && !key.startsWith('GIT_') && !SESSION_ENV_DROP.includes(key)))
  return {
    ...env,
    DISPLAY: display,
    GDK_BACKEND: 'x11',
    GDK_SCALE: String(scenario.scale),
    LAPUTA_CACHE_DIR: path.join(xdgRoot, 'cache', 'laputa'),
    LIBGL_ALWAYS_SOFTWARE: '1',
    NO_AT_BRIDGE: '1',
    XDG_CACHE_HOME: path.join(xdgRoot, 'cache'),
    XDG_CONFIG_HOME: path.join(xdgRoot, 'config'),
    XDG_DATA_HOME: path.join(xdgRoot, 'data'),
    XDG_STATE_HOME: path.join(xdgRoot, 'state'),
    ...scenario.env,
  }
}

function writeAppConfig({ xdgRoot, vaultDir }) {
  for (const dir of ['config', 'data', 'cache', 'state']) ensureDir({ dir: path.join(xdgRoot, dir) })
  // No telemetry, update checks or autogit in a measurement run.
  const settings = {
    analytics_enabled: false,
    auto_pull_interval_minutes: 0,
    autogit_enabled: false,
    automatic_update_checks_enabled: false,
    crash_reporting_enabled: false,
    telemetry_consent: false,
  }
  for (const namespace of ['com.tolaria.app', 'com.tolaria.app.dev']) {
    const configDir = ensureDir({ dir: path.join(xdgRoot, 'config', namespace) })
    writeFile({ file: path.join(configDir, 'vaults.json'), content: JSON.stringify({ active_vault: vaultDir, vaults: [{ label: 'Perf Vault', path: vaultDir }] }) })
    writeFile({ file: path.join(configDir, 'last-vault.txt'), content: vaultDir })
    writeFile({ file: path.join(configDir, 'settings.json'), content: JSON.stringify(settings) })
  }
}

function freeDisplay() {
  for (let number = 140; number < 240; number += 1) {
    if (!pathExists({ target: `/tmp/.X11-unix/X${number}` }) && !pathExists({ target: `/tmp/.X${number}-lock` })) return `:${number}`
  }
  throw new Error('no free X display number')
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

async function waitFor(check, { timeoutMs, label }) {
  const deadline = Date.now() + timeoutMs
  try {
    while (Date.now() < deadline) {
      if (await check().catch(() => false)) return
      await delay(300)
    }
  } catch (error) {
    throw new Error(`stopped waiting for ${label}: ${error.message}`, { cause: error })
  }
  throw new Error(`timed out waiting for ${label}`)
}

function startDetached({ command, args, env, logPath }) {
  const log = openLog({ file: logPath })
  return spawn(command, args, { detached: true, env, stdio: ['ignore', log, log] })
}

// tauri-driver, WebKitWebDriver and the app share the detached session started here.
function stopProcessGroup(child) {
  if (!child?.pid) return
  try {
    execFileSync('pkill', ['-KILL', '-s', String(child.pid)], { stdio: 'ignore' })
  } catch {
    // Nothing left in that session.
  }
}

class WebDriverSession {
  constructor(port) {
    this.base = `http://127.0.0.1:${port}`
    this.sessionId = null
  }

  async request(method, route, body) {
    const response = await fetch(`${this.base}${route.replace('{sid}', this.sessionId)}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      method,
      signal: AbortSignal.timeout(120_000),
    })
    const payload = await response.json()
    if (!response.ok) throw new Error(`WebDriver ${method} ${route}: ${payload.value?.error} ${String(payload.value?.message).slice(0, 300)}`)
    return payload.value
  }

  async start(binary) {
    const value = await this.request('POST', '/session', { capabilities: { alwaysMatch: { 'tauri:options': { application: binary } } } })
    this.sessionId = value.sessionId
  }

  execute(script, args = []) {
    return this.request('POST', '/session/{sid}/execute/sync', { args, script })
  }

  async screenshot() {
    return Buffer.from(await this.request('GET', '/session/{sid}/screenshot'), 'base64')
  }

  end() {
    return this.request('DELETE', '/session/{sid}').catch(() => null)
  }
}

async function waitForAppText(session) {
  await waitFor(async () => (await session.execute('return document.body ? document.body.innerText.length : 0')) > 20, {
    label: 'the app window to render',
    timeoutMs: 90_000,
  })
}

class LaunchedApp {
  constructor({ display, session, processes, scenario }) {
    this.display = display
    this.session = session
    this.processes = processes
    this.scenario = scenario
  }

  js(script, args) {
    return this.session.execute(script, args)
  }

  xdotool(args) {
    return execFileSync('xdotool', args, { encoding: 'utf8', env: { ...process.env, DISPLAY: this.display }, timeout: 120_000 })
  }

  key(...combos) {
    this.xdotool(['key', '--clearmodifiers', ...combos])
  }

  // The app may grow the window to its own minimum width (three panes need about 1030 CSS px),
  // so the report keeps the size the user would actually get.
  async fitWindow() {
    const { width, height } = this.scenario.windowSize
    const scale = this.scenario.scale
    const windowId = this.xdotool(['search', '--onlyvisible', '--name', 'Tolaria']).split(/\s+/).find(Boolean)
    this.xdotool(['windowmove', windowId, '0', '0', 'windowsize', windowId, String(width * scale), String(height * scale), 'windowfocus', windowId])
    await waitFor(async () => {
      const [innerWidth, innerHeight] = await this.js('return [window.innerWidth, window.innerHeight]')
      return Math.abs(innerHeight - height) <= 2 && innerWidth >= width - 2 && innerWidth <= width + 64
    }, { label: `a ${width}x${height} window`, timeoutMs: 15_000 })
    await delay(1000)
    const [innerWidth, innerHeight] = await this.js('return [window.innerWidth, window.innerHeight]')
    this.windowSize = `${innerWidth}x${innerHeight}`
  }

  async close() {
    await this.session.end()
    for (const child of this.processes) stopProcessGroup(child)
    await delay(500)
  }
}

async function dismissOnboarding(session) {
  await session.execute("localStorage.setItem('tolaria:ai-agents-onboarding-dismissed','1'); setTimeout(() => location.reload(), 50); return 1")
  await delay(3000)
  await waitForAppText(session)
}

export async function launchApp({ binary, vaultDir, workDir, scenario }) {
  const display = freeDisplay()
  // Fresh config, cache and web storage for every launch, so no build inherits another's state.
  const xdgRoot = makeTempDir({ parent: workDir, prefix: `xdg-${scenario.name}-` })
  writeAppConfig({ vaultDir, xdgRoot })
  const env = appEnvironment({ baseEnv: process.env, display, scenario, xdgRoot })
  const { width, height } = scenario.windowSize
  const screen = `${width * scenario.scale}x${height * scenario.scale}x24`
  const xvfb = startDetached({ args: [display, '-screen', '0', screen, '-nolisten', 'tcp'], command: 'Xvfb', env, logPath: path.join(workDir, 'xvfb.log') })
  const processes = [xvfb]
  const driverLog = path.join(workDir, `tauri-driver-${scenario.name}.log`)
  try {
    await waitFor(async () => pathExists({ target: `/tmp/.X11-unix/X${display.slice(1)}` }), { label: 'Xvfb', timeoutMs: 15_000 })
    const [port, nativePort] = [await freePort(), await freePort()]
    processes.push(startDetached({ args: ['--port', String(port), '--native-port', String(nativePort)], command: 'tauri-driver', env, logPath: driverLog }))
    const session = new WebDriverSession(port)
    await waitFor(async () => (await fetch(`${session.base}/status`)).ok, { label: 'tauri-driver', timeoutMs: 30_000 })
    await session.start(binary)
    await waitForAppText(session)
    await dismissOnboarding(session)
    const app = new LaunchedApp({ display, processes, scenario, session })
    await app.fitWindow()
    return app
  } catch (error) {
    for (const child of processes) stopProcessGroup(child)
    throw launchFailure(error, readLog(driverLog))
  }
}
