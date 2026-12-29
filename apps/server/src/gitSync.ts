import { rm } from 'node:fs/promises'
import { CO_AUTHOR_LOG_FORMAT, parseCoAuthor } from './coAuthors.ts'
import type { CommitWriters } from './commitWriters.ts'
import { GitError, type GitResult } from './git.ts'
import { type GitRepo, REMOTE } from './gitRepo.ts'
import type { VaultPath } from './paths.ts'
import type { LinkRewrites } from './renameLinks.ts'

export type VaultChange =
  /**
   * `links` is set when a rename rewrote the wikilinks in the file, and nothing else.
   * `conflictCopy` is set when the file kept its local version and upstream's version of it
   * was saved there instead.
   */
  | { kind: 'upsert'; path: VaultPath; links?: LinkRewrites; conflictCopy?: VaultPath }
  | { kind: 'delete'; path: VaultPath }
  | { kind: 'rename'; from: VaultPath; to: VaultPath }

export interface SyncHooks {
  log(message: string): void
  /** A free conflict-copy path next to `path`. */
  conflictPath(path: VaultPath): VaultPath
  /** Files that changed because upstream moved (never the server's own writes). */
  onChanges(changes: VaultChange[]): Promise<void>
}

export interface SyncOptions {
  /**
   * Which version of a file both sides changed keeps its path in a replay. False: upstream's,
   * the local one becomes a conflict copy (a write that pulls first is told so, ADR 0186).
   * True: the local one, already acknowledged to whoever saved it (ADR 0310).
   */
  keepLocal: boolean
}

interface PendingChange {
  path: VaultPath
  /** `null` is a local deletion. */
  bytes: Buffer | null
}

const MAX_PUSH_ATTEMPTS = 3
/**
 * Fetches and pushes may run while a save commits (see `RemoteMirror`): they must not start
 * git's automatic housekeeping, which repacks the refs that commit is updating.
 */
const NO_HOUSEKEEPING = ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false']

/** Splits NUL-separated git output, dropping the empty tail. Git only reports tracked paths. */
function fields({ stdout }: GitResult): VaultPath[] {
  return stdout.split('\0').filter((field) => field.length > 0) as VaultPath[]
}

function parseChanges(diff: GitResult): VaultChange[] {
  const parts = fields(diff)
  const changes: VaultChange[] = []
  let index = 0
  while (index + 1 < parts.length) {
    const status = parts[index]
    const path = parts[index + 1]
    index += 2
    if (status.startsWith('R')) {
      const to = parts[index++]
      changes.push({ kind: 'rename', from: path, to }, { kind: 'upsert', path: to })
    } else {
      changes.push({ kind: status === 'D' ? 'delete' : 'upsert', path })
    }
  }
  return changes
}

/** Keeps the working clone and the git remote in step: fetch and integrate, then push. */
export class GitSync {
  /** Paths whose local version was moved to a conflict copy by the last replay. */
  readonly relocated = new Map<VaultPath, VaultPath>()
  /** Paths that kept their local version in the last replay, with the copy of upstream's. */
  private readonly keptLocal = new Map<VaultPath, VaultPath>()
  private readonly repo: GitRepo
  private readonly hooks: SyncHooks
  private readonly options: SyncOptions

  constructor(repo: GitRepo, hooks: SyncHooks, options: SyncOptions = { keepLocal: false }) {
    this.repo = repo
    this.hooks = hooks
    this.options = options
  }

  /** Fetches and integrates upstream. Returns false when the remote is unreachable. */
  async pull(): Promise<boolean> {
    if (!(await this.fetch())) return false
    await this.integrate()
    return true
  }

  /** Brings what was last fetched into the working clone. Local only: no network. */
  async integrate(): Promise<void> {
    const { repo } = this
    // Only a replay made by this call keeps local versions: a later fast-forward reports none.
    this.keptLocal.clear()
    const before = await repo.head()
    const counts = await repo.run(['rev-list', '--left-right', '--count', `HEAD...${repo.upstream}`])
    const [ahead, behind] = counts.stdout.trim().split('\t').map(Number)
    if (behind === 0) return
    if (ahead > 0) await this.replay()
    else await repo.run(['reset', '-q', '--hard', repo.upstream])
    const diff = await repo.run(['diff', '--name-status', '-M', '-z', before, await repo.head()])
    await this.hooks.onChanges([...parseChanges(diff), ...this.keptLocalChanges()])
  }

  /** A file that kept its local version did not change here, but a copy of it now exists. */
  private keptLocalChanges(): VaultChange[] {
    return [...this.keptLocal].map(([path, conflictCopy]) => ({ kind: 'upsert', path, conflictCopy }))
  }

  /** Pushes pending commits. Returns true when the remote has everything we have. */
  async push(): Promise<boolean> {
    for (let attempt = 1; attempt <= MAX_PUSH_ATTEMPTS; attempt++) {
      const commit = await this.unpushed()
      if (commit === null) return true
      if (await this.pushCommit(commit, attempt)) return true
      // Someone else pushed first: integrate their commits and try again.
      if (!(await this.pull())) return false
    }
    return false
  }

  /** The head when it has commits the remote lacks, null when the remote has everything. */
  async unpushed(): Promise<string | null> {
    const { repo } = this
    const ahead = await repo.run(['rev-list', '--count', `${repo.upstream}..HEAD`])
    return ahead.stdout.trim() === '0' ? null : repo.head()
  }

  /**
   * Pushes `commit` to the branch. Touches no working file, so writes may go on meanwhile;
   * only the remote-tracking ref moves, and only on success. False when rejected or unreachable.
   */
  async pushCommit(commit: string, attempt = 1): Promise<boolean> {
    const { repo } = this
    const pushed = await this.reach([...NO_HOUSEKEEPING, 'push', '-q', REMOTE, `${commit}:refs/heads/${repo.branch}`], `push failed (attempt ${attempt})`)
    if (pushed) await repo.run(['update-ref', repo.upstream, commit])
    return pushed
  }

  /** Fetches upstream into its remote-tracking ref. Touches no working file. */
  fetch(): Promise<boolean> {
    const { branch, upstream } = this.repo
    return this.reach([...NO_HOUSEKEEPING, 'fetch', '-q', REMOTE, `+refs/heads/${branch}:${upstream}`], 'fetch failed, continuing on local state')
  }

  /** Runs a command that talks to the remote. A git failure is logged and answered with false. */
  private async reach(args: string[], failure: string): Promise<boolean> {
    try {
      await this.repo.run(args)
      return true
    } catch (error) {
      if (!(error instanceof GitError)) throw error
      // What the remote answered is not ours: quoted, it stays on one line and cannot steer a terminal.
      this.hooks.log(`${failure}: ${JSON.stringify(error.message)}`)
      return false
    }
  }

  /**
   * Whether the remote dropped commits it once had. What is unpushed here still builds on them,
   * and joining it would bring them back.
   */
  private async rewritten(base: string): Promise<boolean> {
    const { repo } = this
    const known = await repo.run(['merge-base', '--fork-point', repo.upstream, 'HEAD'], { okCodes: [1] })
    return known.stdout.trim() !== base
  }

  /**
   * Local commits that never reached the remote meet new upstream commits. Upstream becomes
   * the ground; local changes are re-applied on top, one file at a time (last write wins),
   * and a local version of a file that upstream also changed becomes a conflict copy. The
   * commit joins both histories, so what happened to a note here can still be followed.
   */
  private async replay(): Promise<void> {
    const { repo } = this
    const base = (await repo.run(['merge-base', 'HEAD', repo.upstream])).stdout.trim()
    const theirs = await repo.run(['diff', '--name-only', '--no-renames', '-z', base, repo.upstream])
    const contested = new Set(fields(theirs))
    const pending = await this.localChanges(base, contested)
    const writers = await this.localWriters(base)
    const unpushed = await repo.head()
    const rewritten = await this.rewritten(base)
    try {
      await repo.run(['reset', '-q', '--hard', repo.upstream])
      this.relocated.clear()
      for (const change of pending) await this.reapply(change, contested)
      await repo.run(['add', '-A', '-f'])
      const message = `Replay ${pending.length} local change(s) onto upstream`
      if (rewritten) await repo.commitStaged(message, writers)
      else await repo.commitJoined(message, unpushed, writers)
    } catch (error) {
      // The unpushed commits exist nowhere else: put them back before reporting the failure.
      await repo.run(['reset', '-q', '--hard', unpushed])
      throw error
    }
  }

  /** Who the unpushed local commits name: the replay that replaces them keeps naming them. */
  private async localWriters(base: string): Promise<CommitWriters> {
    const log = await this.repo.run(['log', CO_AUTHOR_LOG_FORMAT, `${base}..HEAD`])
    const named = log.stdout.split('\n').map(parseCoAuthor)
    return named.filter((author) => author !== null).map((author) => ({ author }))
  }

  /** What the unpushed local commits changed. A deletion of a contested file is dropped. */
  private async localChanges(base: string, contested: Set<VaultPath>): Promise<PendingChange[]> {
    const mine = await this.repo.run(['diff', '--name-status', '--no-renames', '-z', base, 'HEAD'])
    const parts = fields(mine)
    const pending: PendingChange[] = []
    for (let index = 0; index + 1 < parts.length; index += 2) {
      const path = parts[index + 1]
      if (parts[index] !== 'D') pending.push({ path, bytes: await this.repo.readIfExists(path) })
      else if (!contested.has(path)) pending.push({ path, bytes: null })
    }
    return pending
  }

  private async reapply({ path, bytes }: PendingChange, contested: Set<VaultPath>): Promise<void> {
    if (bytes === null) {
      await rm(this.repo.abs(path), { force: true })
      return
    }
    const existing = await this.repo.readIfExists(path)
    if (existing?.equals(bytes)) return
    if (existing && contested.has(path)) return this.splitContested(path, { local: bytes, upstream: existing })
    const target = await this.freePath(path)
    if (target !== path) this.relocated.set(path, target)
    await this.repo.writeAtomic(target, bytes)
  }

  /** Both sides changed the file: one version keeps the path, the other becomes a conflict copy. */
  private async splitContested(path: VaultPath, versions: { local: Buffer; upstream: Buffer }): Promise<void> {
    const copy = this.hooks.conflictPath(path)
    if (!this.options.keepLocal) {
      this.relocated.set(path, copy)
      await this.repo.writeAtomic(copy, versions.local)
      return
    }
    this.keptLocal.set(path, copy)
    await this.repo.writeAtomic(copy, versions.upstream)
    await this.repo.writeAtomic(path, versions.local)
  }

  /**
   * Upstream may have put a file where this path needs a folder, or a folder where it needs
   * a file. The local version then goes next to whatever is in the way, as a conflict copy.
   */
  private async freePath(path: VaultPath): Promise<VaultPath> {
    const blocker = await this.repo.blocker(path)
    if (!blocker) return path
    return `${this.hooks.conflictPath(blocker)}${path.slice(blocker.length)}` as VaultPath
  }
}
