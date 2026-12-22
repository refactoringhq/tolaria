import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// TOL-607: a native Windows crash reached Sentry with no file or function names
// because the release never uploaded tolaria.exe's debug symbols. The Windows
// release job runs this right after `pnpm tauri build`; sentry-cli reads
// SENTRY_AUTH_TOKEN from the environment, and without it nothing is uploaded.

export const SENTRY_CLI_PACKAGE = '@sentry/cli@2.55.0'
export const DEFAULT_DESKTOP_PROJECT = 'javascript-react'
export const WINDOWS_RELEASE_DIR = join('src-tauri', 'target', 'x86_64-pc-windows-msvc', 'release')
export const WINDOWS_DEBUG_FILES = ['tolaria.exe', 'tolaria.pdb']

function trimmed(env, name) {
  return (env[name] ?? '').trim()
}

function requiredDebugFiles(releaseDir, fileExists) {
  const files = WINDOWS_DEBUG_FILES.map((name) => join(releaseDir, name))
  const missing = files.filter((file) => !fileExists(file))
  if (missing.length > 0) {
    throw new Error(`Windows debug files are missing: ${missing.join(', ')}`)
  }
  return files
}

/** `{ skip }` without an upload token, otherwise the `npx` arguments for the upload. */
export function planDebugSymbolUpload({ env, releaseDir, fileExists }) {
  if (!trimmed(env, 'SENTRY_AUTH_TOKEN')) return { skip: 'SENTRY_AUTH_TOKEN is not set' }
  const org = trimmed(env, 'SENTRY_ORG')
  if (!org) throw new Error('SENTRY_ORG is not set (needed with SENTRY_AUTH_TOKEN)')
  const project = trimmed(env, 'SENTRY_DESKTOP_PROJECT') || DEFAULT_DESKTOP_PROJECT
  const files = requiredDebugFiles(releaseDir, fileExists)
  return {
    args: ['--yes', SENTRY_CLI_PACKAGE, 'debug-files', 'upload', '--org', org, '--project', project, '--wait', ...files],
  }
}

function main() {
  const plan = planDebugSymbolUpload({
    env: process.env,
    releaseDir: WINDOWS_RELEASE_DIR,
    fileExists: existsSync,
  })
  if (plan.skip) {
    console.warn(`Skipping the Windows debug symbol upload: ${plan.skip}`)
    return
  }
  execFileSync('npx', plan.args, { stdio: 'inherit', shell: process.platform === 'win32' })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
}
