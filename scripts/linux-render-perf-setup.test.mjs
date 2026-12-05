import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { appEnvironment } from './linux-render-perf-app.mjs'
import { findMainBuild, recordMainBuild } from './linux-render-perf-baseline.mjs'
import { ensureDir, listDir, makeTempDir, readText, removeTree, writeFile } from './linux-render-perf-files.ts'
import { createFixtureVault, LIST_NOTE_COUNT, listNoteName, longNote, typingNote } from './linux-render-perf-fixture.mjs'
import { ACCELERATED_ENV, CPU_PAINT_ENV } from './linux-render-perf-gate.mjs'
import { LAUNCHES, requestedScenarios, selectLaunches, TYPED_TEXT, TYPING_WARMUPS } from './linux-render-perf-scenarios.mjs'

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')

test('the app always starts with the production AppImage CPU-paint values, without credentials or Wayland', () => {
  const env = appEnvironment({
    baseEnv: { CODESCENE_PAT: 'x', GIT_DIR: '/repo/.git', HOME: '/home/agent', WAYLAND_DISPLAY: 'wayland-0', WEBKIT_DISABLE_COMPOSITING_MODE: '0', XDG_SESSION_TYPE: 'wayland' },
    display: ':150',
    scenario: { env: CPU_PAINT_ENV, scale: 1 },
    xdgRoot: '/tmp/perf',
  })
  assert.equal(env.WEBKIT_DISABLE_DMABUF_RENDERER, '1')
  assert.equal(env.WEBKIT_DISABLE_COMPOSITING_MODE, '1')
  assert.equal(env.DISPLAY, ':150')
  assert.equal(env.GDK_BACKEND, 'x11')
  assert.equal(env.XDG_CONFIG_HOME, '/tmp/perf/config')
  assert.equal(env.HOME, '/home/agent')
  for (const key of ['CODESCENE_PAT', 'GIT_DIR', 'WAYLAND_DISPLAY', 'XDG_SESSION_TYPE']) assert.equal(key in env, false)
})

test('the gated launches cover 1920x1080 typing and scrolling plus 1000x700 typing in the CPU-paint environment', () => {
  const gated = selectLaunches({ diagnostics: false })
  assert.ok(gated.every(launch => launch.env === CPU_PAINT_ENV && launch.scale === 1))
  assert.deepEqual(requestedScenarios(gated), ['typing-1920x1080', 'scroll-note-1920x1080', 'scroll-list-1920x1080', 'typing-1000x700'])
  assert.deepEqual(gated.map(launch => `${launch.windowSize.width}x${launch.windowSize.height}`), ['1920x1080', '1000x700'])
})

test('diagnostics add HiDPI scale 2 and the accelerated override without gating them', () => {
  const diagnostics = LAUNCHES.filter(launch => launch.diagnostic)
  assert.deepEqual(diagnostics.map(launch => [launch.name, launch.scale, launch.env]), [
    ['large-hidpi', 2, CPU_PAINT_ENV],
    ['large-accelerated', 1, ACCELERATED_ENV],
  ])
  assert.equal(selectLaunches({ diagnostics: true }).length, LAUNCHES.length)
})

test('typing keeps at least 40 measured keystrokes after warmups', () => {
  assert.ok(TYPED_TEXT.length - TYPING_WARMUPS >= 40)
})

test('the fixture adds a short typing note, a long note and a scrollable list to a demo vault copy', () => {
  assert.match(typingNote(), /^---\ntype: Note\n---\n\n# Perf Typing Probe\n/)
  assert.match(longNote(), /## Section 120\n/)
  assert.equal(listNoteName(7), 'perf-list-0007.md')

  const workDir = makeTempDir({ parent: os.tmpdir(), prefix: 'perf-fixture-test-' })
  const repoHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' })
  process.env.GIT_DIR = path.join(workDir, 'not-the-fixture.git')
  try {
    const vaultDir = createFixtureVault({ repoRoot, vaultDir: path.join(workDir, 'vault') })
    assert.equal(listDir({ dir: path.join(vaultDir, 'perf-list') }).length, LIST_NOTE_COUNT)
    assert.equal(readText({ file: path.join(vaultDir, 'perf-typing-probe.md') }), typingNote())
    assert.ok(listDir({ dir: vaultDir }).includes('.git'))
    delete process.env.GIT_DIR
    assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }), repoHead)
  } finally {
    delete process.env.GIT_DIR
    removeTree({ dir: workDir })
  }
})

function gitRepoWithCommits(dir, count) {
  // Drop GIT_DIR and friends a git hook exports, so these commits never reach the real repo.
  const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  const git = args => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...baseEnv, GIT_AUTHOR_EMAIL: 't@t', GIT_AUTHOR_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_COMMITTER_NAME: 't' } }).trim()
  git(['init', '-q', '-b', 'main'])
  for (let index = 0; index < count; index += 1) git(['commit', '-q', '--allow-empty', '-m', `c${index}`])
  return git(['rev-list', 'HEAD']).split('\n')
}

test('records passing builds and measures the newest one already on main, keeping two', () => {
  const workDir = makeTempDir({ parent: os.tmpdir(), prefix: 'perf-baseline-test-' })
  try {
    const gitDir = path.join(workDir, 'repo')
    ensureDir({ dir: gitDir })
    const shas = gitRepoWithCommits(gitDir, 4)
    const binary = path.join(workDir, 'fake-tolaria')
    writeFile({ file: binary, content: 'not an ELF file' })
    const baselineDir = path.join(workDir, 'builds')
    for (const sha of [shas[3], shas[2], shas[1]]) recordMainBuild({ baselineDir, binary, repoRoot: gitDir, report: { sha } })
    assert.deepEqual(listDir({ dir: baselineDir }), [shas[1], shas[2]].sort())
    const found = findMainBuild({ baselineDir, baselineRef: 'HEAD', headSha: shas[0], repoRoot: gitDir })
    assert.equal(found.sha, shas[1])
    assert.equal(readText({ file: found.binary }), 'not an ELF file')
    assert.equal(findMainBuild({ baselineDir, baselineRef: shas[3], headSha: shas[0], repoRoot: gitDir }), null)
    assert.equal(findMainBuild({ baselineDir: path.join(workDir, 'missing'), baselineRef: 'HEAD', headSha: shas[0], repoRoot: gitDir }), null)
  } finally {
    removeTree({ dir: workDir })
  }
})
