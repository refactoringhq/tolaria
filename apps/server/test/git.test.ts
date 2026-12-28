import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GitError, git } from '../src/git.ts'
import { GitRepo } from '../src/gitRepo.ts'
import type { VaultPath } from '../src/paths.ts'
import { createFixture } from './helpers.ts'

describe('git', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tolaria-git-test-'))
    await git(dir, ['init', '-q', '-b', 'main'])
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(dir, { recursive: true, force: true })
  })

  it('returns stdout of a successful command', async () => {
    expect(await git(dir, ['rev-parse', '--is-inside-work-tree'])).toEqual({ stdout: 'true\n', code: 0 })
  })

  it('rejects with the exit code and stderr of a failed command', async () => {
    const failure = await git(dir, ['rev-parse', '--verify', 'no-such-ref']).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(GitError)
    expect(failure).toMatchObject({ name: 'GitError', code: 128 })
    expect((failure as GitError).message).toContain('git rev-parse --verify no-such-ref failed (128)')
  })

  it('treats listed exit codes as answers', async () => {
    const result = await git(dir, ['rev-parse', '-q', '--verify', 'no-such-ref'], { okCodes: [1] })
    expect(result.code).toBe(1)
  })

  it('reports a command that could not run at all', async () => {
    const failure = await git(join(dir, 'missing'), ['status']).catch((error: unknown) => error)
    expect(failure).toMatchObject({ name: 'GitError', code: -1 })
  })

  it('ignores a repository inherited from the environment, as inside a git hook', async () => {
    vi.stubEnv('GIT_DIR', '/nonexistent/.git')
    vi.stubEnv('GIT_WORK_TREE', '/nonexistent')
    expect((await git(dir, ['rev-parse', '--is-inside-work-tree'])).stdout).toBe('true\n')
  })

  it('gives a command its standard input', async () => {
    const result = await git(dir, ['hash-object', '--stdin'], { input: 'hello\n' })
    expect(result.stdout.trim()).toBe('ce013625030ba8dba906f756967f9e9ca394464a')
  })

  it('reports a command that ends before it has read its standard input', async () => {
    const input = 'x'.repeat(4 * 1024 * 1024)
    const failure = await git(dir, ['no-such-command'], { input }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(GitError)
  })

  it('treats paths as data, not as pathspec patterns', async () => {
    const result = await git(dir, ['ls-files', '--', ':(glob)*.md'])
    expect(result.stdout).toBe('')
  })

  it('flushes commits and the refs that name them to disk, so an acknowledged save survives a crash', async () => {
    // git documents `committed` as objects only: the branch ref has to be named on its own.
    const components = (await git(dir, ['config', '--get', 'core.fsync'])).stdout.trim().split(',')
    expect(components).toEqual(expect.arrayContaining(['committed', 'reference']))
    expect((await git(dir, ['config', '--get', 'core.fsyncMethod'])).stdout.trim()).toBe('batch')
  })

  it('flushes a branch ref to disk when only the ref moves', async () => {
    await git(dir, ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'one'])
    const trace = join(dir, 'trace.json')
    await git(dir, ['update-ref', 'refs/heads/other', 'HEAD'], { env: { GIT_TRACE2_EVENT: trace } })
    const flushes = (await readFile(trace, 'utf8'))
      .split('\n')
      .filter((line) => line.includes('"category":"fsync"') && line.includes('"name":"hardware-flush"'))
    expect(flushes).not.toHaveLength(0)
  })
})

describe('GitRepo.open', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'tolaria-repo-test-'))
  })

  afterEach(() => rm(root, { recursive: true, force: true }))

  it('needs a remote URL when there is no clone yet', async () => {
    await expect(GitRepo.open({ dir: join(root, 'vault') })).rejects.toThrowError(/a remote URL is required/)
  })

  it('refuses an empty remote instead of inventing a first commit', async () => {
    const remote = join(root, 'empty.git')
    await git(root, ['init', '-q', '--bare', '-b', 'main', remote])
    await expect(GitRepo.open({ dir: join(root, 'vault'), remoteUrl: remote })).rejects.toThrowError(
      /the remote has no commits/,
    )
  })
  it('knows its head after each commit, whether the branch ref is a file or packed', async () => {
    const fixture = await createFixture()
    const repo = await GitRepo.open({ dir: fixture.vaultDir, remoteUrl: fixture.remote })
    const revParse = async () => (await git(repo.dir, ['rev-parse', 'HEAD'])).stdout.trim()

    await repo.commitFile('note.md' as VaultPath, Buffer.from('one'), 'Create note.md')
    expect(await repo.head()).toBe(await revParse())
    await repo.run(['pack-refs', '--all'])
    await repo.commitFile('note.md' as VaultPath, Buffer.from('two'), 'Update note.md')
    expect(await repo.head()).toBe(await revParse())
    await repo.run(['pack-refs', '--all'])
    expect(await repo.head()).toBe(await revParse())
    await fixture.cleanup()
  })
})
