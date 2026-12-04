// Stores the app builds of passing main commits for the Linux render latency gate (TOL-512).
// Each run measures the newest stored main build next to the candidate on the same host, so a
// busy or different machine slows both alike instead of failing the comparison.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { selectBaseline, staleCandidates } from './linux-render-perf-gate.mjs'

const KEEP_BUILDS = 2
const BINARY_NAME = 'tolaria'

function gitOutput({ repoRoot, args }) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}

function gitSucceeds({ repoRoot, args }) {
  try {
    gitOutput({ args, repoRoot })
    return true
  } catch {
    return false
  }
}

function readCandidates({ baselineDir, repoRoot }) {
  if (!baselineDir || !existsSync(baselineDir)) return []
  return readdirSync(baselineDir)
    .filter(sha => /^[0-9a-f]{40}$/.test(sha) && existsSync(path.join(baselineDir, sha, BINARY_NAME)))
    .flatMap((sha) => {
      try {
        return [{ binary: path.join(baselineDir, sha, BINARY_NAME), depth: Number(gitOutput({ args: ['rev-list', '--count', sha], repoRoot })), dir: path.join(baselineDir, sha), sha }]
      } catch {
        return []
      }
    })
}

export function findMainBuild({ baselineDir, baselineRef, headSha, repoRoot }) {
  const candidates = readCandidates({ baselineDir, repoRoot })
  const isOnMain = sha => gitSucceeds({ args: ['merge-base', '--is-ancestor', sha, baselineRef], repoRoot })
  return selectBaseline({ candidates, headSha, isOnMain })
}

function copyStripped(source, destination) {
  try {
    execFileSync('strip', ['-o', destination, source], { stdio: 'ignore' })
  } catch {
    copyFileSync(source, destination)
  }
}

export function recordMainBuild({ baselineDir, binary, report, repoRoot }) {
  const dir = path.join(baselineDir, report.sha)
  mkdirSync(dir, { recursive: true })
  copyStripped(binary, path.join(dir, BINARY_NAME))
  writeFileSync(path.join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  const candidates = readCandidates({ baselineDir, repoRoot })
  for (const stale of staleCandidates(candidates, KEEP_BUILDS)) rmSync(stale.dir, { force: true, recursive: true })
  console.log(`Recorded the build of ${report.sha} in ${baselineDir}; it becomes the main baseline once that commit is on main.`)
}
