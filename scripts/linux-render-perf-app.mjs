// Starts the real Tolaria Linux app under Xvfb through tauri-driver (WebKitWebDriver) for the
// Linux render latency gate (TOL-512). Input goes through real X11 events (xdotool) so key
// presses and wheel ticks travel GTK -> WebKitGTK -> DOM like a user's would.
import { execFileSync, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { ensureDir, makeTempDir, openLog, pathExists, readText, writeFile } from './linux-render-perf-files.ts'

const SECRET_ENV = /TOKEN|_PAT|API_KEY|SECRET|PASSWORD/
// The app talks to a private session bus (startBus), never to the host user's.
const SESSION_ENV_DROP = ['WAYLAND_DISPLAY', 'XDG_SESSION_TYPE', 'APPIMAGE', 'APPDIR', 'DBUS_SESSION_BUS_ADDRESS']
// The app's deep-link setup runs update-desktop-database and xdg-mime and panics without them;
// its single-instance setup panics without a D-Bus session bus.
const REQUIRED_TOOLS = ['Xvfb', 'dbus-daemon', 'xdotool', 'tauri-driver', 'WebKitWebDriver', 'update-desktop-database', 'xdg-mime']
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

// Xvfb writes the display number it claimed to this pipe when it is ready.
export function displayFromFdOutput(output) {
  const match = /^(\d+)\n/.exec(output)
  return match ? `:${match[1]}` : null
}

// dbus-daemon writes the address it listens on to this pipe when it is ready.
export function busAddressFromFdOutput(output) {
  const match = /^(\S+)\n/.exec(output)
  return match ? match[1] : null
}

// Starts a detached server that reports readiness on fd 3, and resolves with what it reported.
function startReporting({ command, args, env, logPath, parse }) {
  const log = openLog({ file: logPath })
  const child = spawn(command, args, { detached: true, env, stdio: ['ignore', log, log, 'pipe'] })
  const ready = new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${command}`)), 15_000)
    child.once('exit', code => {
      clearTimeout(timer)
      reject(new Error(`${command} exited with code ${code}`))
    })
    child.stdio[3].on('data', chunk => {
      output += chunk
      const found = parse(output)
      if (!found) return
      clearTimeout(timer)
      resolve(found)
    })
  })
  return { child, ready }
}

// Xvfb chooses a free display itself (-displayfd), so lock files left by a killed server
// never exhaust a fixed range of display numbers.
function startXvfb({ env, logPath, screen }) {
  const args = ['-displayfd', '3', '-screen', '0', screen, '-nolisten', 'tcp']
  return startReporting({ args, command: 'Xvfb', env, logPath, parse: displayFromFdOutput })
}

// CircleCI machines have no session bus, and a shared one would let launches see each other.
function startBus({ env, logPath }) {
  const args = ['--session', '--nofork', '--nopidfile', '--print-address=3']
  return startReporting({ args, command: 'dbus-daemon', env, logPath, parse: busAddressFromFdOutput })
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

function signalSession(child, signal) {
  try {
    execFileSync('pkill', [signal, '-s', String(child.pid)], { stdio: 'ignore' })
  } catch {
    // Nothing left in that session.
  }
}

// tauri-driver, WebKitWebDriver and the app share the detached session started here. A TERM
// first lets Xvfb remove its lock file and socket; KILL then ends anything still running.
async function stopProcessGroups(children) {
  const started = children.filter(child => child?.pid)
  for (const child of started) signalSession(child, '-TERM')
  await delay(500)
  for (const child of started) signalSession(child, '-KILL')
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
    await stopProcessGroups(this.processes)
  }
}

async function dismissOnboarding(session) {
  await session.execute("localStorage.setItem('tolaria:ai-agents-onboarding-dismissed','1'); setTimeout(() => location.reload(), 50); return 1")
  await delay(3000)
  await waitForAppText(session)
}

export async function launchApp({ binary, vaultDir, workDir, scenario }) {
  // Fresh config, cache and web storage for every launch, so no build inherits another's state.
  const xdgRoot = makeTempDir({ parent: workDir, prefix: `xdg-${scenario.name}-` })
  writeAppConfig({ vaultDir, xdgRoot })
  const { width, height } = scenario.windowSize
  const screen = `${width * scenario.scale}x${height * scenario.scale}x24`
  const baseEnv = appEnvironment({ baseEnv: process.env, display: '', scenario, xdgRoot })
  const xvfb = startXvfb({ env: baseEnv, logPath: path.join(workDir, 'xvfb.log'), screen })
  const bus = startBus({ env: baseEnv, logPath: path.join(workDir, 'dbus.log') })
  const processes = [xvfb.child, bus.child]
  const driverLog = path.join(workDir, `tauri-driver-${scenario.name}.log`)
  try {
    const [display, busAddress] = await Promise.all([xvfb.ready, bus.ready])
    const env = { ...baseEnv, DBUS_SESSION_BUS_ADDRESS: busAddress, DISPLAY: display }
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
    await stopProcessGroups(processes)
    throw launchFailure(error, readLog(driverLog))
  }
}
