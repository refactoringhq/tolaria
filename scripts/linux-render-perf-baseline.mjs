// Stores the app builds of passing main commits for the Linux render latency gate (TOL-512).
// Each run measures the newest stored main build next to the candidate on the same host, so a
// busy or different machine slows both alike instead of failing the comparison.
import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { copyFile, ensureDir, listDir, pathExists, removeTree, writeFile } from './linux-render-perf-files.ts'
import { selectBaseline, staleCandidates } from './linux-render-perf-gate.mjs'

const KEEP_BUILDS = 2
const BINARY_NAME = 'tolaria'

// Without GIT_DIR and friends (a git hook exports them), git answers for repoRoot only.
const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))

function gitOutput({ repoRoot, args }) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', env: gitEnv(), stdio: ['ignore', 'pipe', 'ignore'] }).trim()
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
  if (!baselineDir) return []
  return listDir({ dir: baselineDir })
    .filter(sha => /^[0-9a-f]{40}$/.test(sha) && pathExists({ target: path.join(baselineDir, sha, BINARY_NAME) }))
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
    copyFile({ from: source, to: destination })
  }
}

// The gate measures a private stripped copy of the candidate, stripped like the stored main
// builds: the shared CARGO_TARGET_DIR can be rebuilt by another worktree while the gate runs.
export function snapshotBinary({ binary, dir }) {
  const snapshot = path.join(ensureDir({ dir }), BINARY_NAME)
  copyStripped(binary, snapshot)
  return snapshot
}

export function recordMainBuild({ baselineDir, binary, report, repoRoot }) {
  const dir = ensureDir({ dir: path.join(baselineDir, report.sha) })
  copyStripped(binary, path.join(dir, BINARY_NAME))
  writeFile({ file: path.join(dir, 'report.json'), content: `${JSON.stringify(report, null, 2)}\n` })
  const candidates = readCandidates({ baselineDir, repoRoot })
  for (const stale of staleCandidates(candidates, KEEP_BUILDS)) removeTree({ dir: stale.dir })
  process.stdout.write(`Recorded the build of ${report.sha} in ${baselineDir}; it becomes the main baseline once that commit is on main.\n`)
}
