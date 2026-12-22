import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// TOL-607: tao 0.35 (which Tauri 2.11 ships) crashes Tolaria on Windows with
// "called `Option::unwrap()` on a `None` value" when a system command (moving,
// sizing, the window menu) swallows a key-down and then dispatches its dead
// char: the WM_DEADCHAR / WM_SYSDEADCHAR arm of `KeyEventBuilder::process_message`
// in platform_impl/windows/keyboard.rs unwraps the missing key event. Upstream
// tao fixed it with a `let ... else` after 0.38.0, in no released version yet.
// The Windows release job runs this before `pnpm tauri build`: it fetches the
// locked tao crate, checks it against Cargo.lock, applies upstream's guard and
// points Cargo at the patched copy.

export const TAO_KEYBOARD_FILE = join('src', 'platform_impl', 'windows', 'keyboard.rs')
const DEAD_CHAR_ARM = 'win32wm::WM_DEADCHAR | win32wm::WM_SYSDEADCHAR => {'
const UNPAIRED_DEAD_CHAR = 'let event_info = self.event_info.take().unwrap();'
const PAIRED_DEAD_CHAR = 'let Some(event_info) = self.event_info'
const MAX_ARM_TO_UNWRAP_DISTANCE = 300

function packageBlocks(lockText) {
  return lockText.split('[[package]]').slice(1)
}

function lockField(block, field) {
  const prefix = `${field} = "`
  const line = block.split('\n').find((candidate) => candidate.startsWith(prefix) && candidate.endsWith('"'))
  return line?.slice(prefix.length, -1)
}

/** The single locked registry version of `name`, with its crates.io checksum. */
export function lockedPackage(lockText, name) {
  const matches = packageBlocks(lockText).filter((block) => lockField(block, 'name') === name)
  if (matches.length !== 1) {
    throw new Error(`Expected one locked ${name} package, found ${matches.length}`)
  }
  const version = lockField(matches[0], 'version')
  const checksum = lockField(matches[0], 'checksum')
  if (!version || !checksum) throw new Error(`The locked ${name} package has no registry checksum`)
  return { version, checksum }
}

export function verifyChecksum(bytes, expected) {
  const actual = createHash('sha256').update(bytes).digest('hex')
  if (actual !== expected) {
    throw new Error(`Downloaded crate checksum ${actual} does not match Cargo.lock ${expected}`)
  }
}

function unwrapFollowsDeadCharArm(source, unwrapAt) {
  const armAt = source.lastIndexOf(DEAD_CHAR_ARM, unwrapAt)
  return armAt >= 0 && unwrapAt - armAt <= MAX_ARM_TO_UNWRAP_DISTANCE
}

/** `{ status: 'patched', source }`, or `{ status: 'already-fixed' }` once tao ships the guard. */
export function patchDeadCharUnwrap(source) {
  const unwrapAt = source.indexOf(UNPAIRED_DEAD_CHAR)
  if (unwrapAt < 0 && source.includes(PAIRED_DEAD_CHAR)) return { status: 'already-fixed' }
  const isSingleDeadCharUnwrap =
    unwrapAt >= 0 &&
    source.indexOf(UNPAIRED_DEAD_CHAR, unwrapAt + 1) < 0 &&
    unwrapFollowsDeadCharArm(source, unwrapAt)
  if (!isSingleDeadCharUnwrap) {
    throw new Error(`tao's dead-char handling changed; update the TOL-607 patch in ${TAO_KEYBOARD_FILE}`)
  }
  const guard = [
    'let Some(event_info) = self.event_info.take() else {',
    '          // TOL-607: a system command swallowed the key-down; there is nothing to finish.',
    '          return vec![];',
    '        };',
  ].join('\n')
  return { status: 'patched', source: source.replace(UNPAIRED_DEAD_CHAR, guard) }
}

export function cargoPatchConfig(crateDir) {
  const path = crateDir.replaceAll('\\', '/')
  return `[patch.crates-io]\ntao = { path = ${JSON.stringify(path)} }\n`
}

/** The Cargo config to write, or null when it already points at this patch. */
export function mergedCargoConfig(existing, patchConfig) {
  if (existing.includes(patchConfig)) return null
  if (existing.includes('[patch.crates-io]')) {
    throw new Error('src-tauri/.cargo/config.toml already patches crates; merge the TOL-607 tao patch by hand')
  }
  return existing + patchConfig
}

async function downloadCrate({ version, checksum }) {
  const response = await fetch(`https://static.crates.io/crates/tao/tao-${version}.crate`)
  if (!response.ok) throw new Error(`Downloading tao ${version} failed with HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  verifyChecksum(bytes, checksum)
  return bytes
}

function extractCrate(bytes, version, workDir) {
  rmSync(workDir, { recursive: true, force: true })
  mkdirSync(workDir, { recursive: true })
  const archive = join(workDir, `tao-${version}.crate`)
  writeFileSync(archive, bytes)
  execFileSync('tar', ['-xzf', `tao-${version}.crate`], { cwd: workDir, stdio: 'inherit' })
  return join(workDir, `tao-${version}`)
}

async function main(tauriDir = resolve('src-tauri')) {
  const locked = lockedPackage(readFileSync(join(tauriDir, 'Cargo.lock'), 'utf8'), 'tao')
  const crateDir = extractCrate(await downloadCrate(locked), locked.version, join(tauriDir, 'target', 'tol-607-tao'))
  const keyboardFile = join(crateDir, TAO_KEYBOARD_FILE)
  const result = patchDeadCharUnwrap(readFileSync(keyboardFile, 'utf8'))
  if (result.status === 'already-fixed') {
    console.log(`tao ${locked.version} already guards unpaired dead chars; no patch needed.`)
    return
  }
  writeFileSync(keyboardFile, result.source)
  const configFile = join(tauriDir, '.cargo', 'config.toml')
  mkdirSync(dirname(configFile), { recursive: true })
  const existing = existsSync(configFile) ? readFileSync(configFile, 'utf8') : ''
  const config = mergedCargoConfig(existing, cargoPatchConfig(crateDir))
  if (config !== null) writeFileSync(configFile, config)
  console.log(`Patched tao ${locked.version} for unpaired dead chars (TOL-607).`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv[2])
}
