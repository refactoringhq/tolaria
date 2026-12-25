import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import {
  DEFAULT_DESKTOP_PROJECT,
  SENTRY_CLI_PACKAGE,
  planDebugSymbolUpload,
} from './upload-windows-debug-symbols.mjs'

const releaseDir = join('target', 'release')
const exe = join(releaseDir, 'tolaria.exe')
const pdb = join(releaseDir, 'tolaria.pdb')
const allFilesExist = () => true
const uploadEnv = { SENTRY_AUTH_TOKEN: 'test-only', SENTRY_ORG: 'test-org' }

function plan(env, fileExists = allFilesExist) {
  return planDebugSymbolUpload({ env, releaseDir, fileExists })
}

function windowsReleaseJob() {
  const config = readFileSync('.circleci/config.yml', 'utf8')
  const start = config.indexOf('  build-windows-release:')
  const end = config.indexOf('\n  publish-github-release:', start)
  return config.slice(start, end)
}

describe('Windows debug symbol upload', () => {
  it('skips without an upload token', () => {
    assert.deepEqual(plan({ SENTRY_ORG: 'test-org' }), { skip: 'SENTRY_AUTH_TOKEN is not set' })
  })

  it('needs the Sentry organization once a token is set', () => {
    assert.throws(() => plan({ SENTRY_AUTH_TOKEN: 'test-only' }), /SENTRY_ORG is not set/)
  })

  it('uploads the executable and its PDB to the desktop project and waits for processing', () => {
    assert.deepEqual(plan(uploadEnv).args, [
      '--yes', SENTRY_CLI_PACKAGE, 'debug-files', 'upload',
      '--org', 'test-org', '--project', DEFAULT_DESKTOP_PROJECT, '--wait', exe, pdb,
    ])
  })

  it('lets the release context choose another desktop project', () => {
    const args = plan({ ...uploadEnv, SENTRY_DESKTOP_PROJECT: ' tolaria-desktop ' }).args
    assert.equal(args[args.indexOf('--project') + 1], 'tolaria-desktop')
  })

  it('fails when the build left no PDB behind', () => {
    assert.throws(() => plan(uploadEnv, (file) => file !== pdb), /debug files are missing: .*tolaria\.pdb/)
  })

  it('runs after every Windows release build, with line tables in the PDB', () => {
    const job = windowsReleaseJob()
    const build = job.indexOf('pnpm tauri build --target x86_64-pc-windows-msvc')
    const lineTables = job.indexOf('$env:CARGO_PROFILE_RELEASE_DEBUG = "line-tables-only"')
    const upload = job.indexOf('node scripts/upload-windows-debug-symbols.mjs')

    assert.ok(lineTables > 0 && lineTables < build, 'line tables must be enabled before the build')
    assert.ok(upload > build, 'the upload must run after the build')
  })
})
