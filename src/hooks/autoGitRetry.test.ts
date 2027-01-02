import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GitPushResult, GitRemoteStatus } from '../types'
import { useAutoGit } from './useAutoGit'
import { useCommitFlow } from './useCommitFlow'
import { useMainAppCommitFlow } from './main-app/useMainAppCommitFlow'

const push = vi.hoisted(() => vi.fn())
vi.mock('../mock-tauri', () => ({
  isTauri: () => false,
  mockInvoke: (command: string, { vaultPath }: { vaultPath: string }) => {
    if (command === 'git_commit') return Promise.resolve('Committed')
    if (command !== 'git_push') throw new Error(`Unexpected command: ${command}`)
    return push(vaultPath)
  },
}))
vi.mock('../lib/telemetry', () => ({ trackEvent: vi.fn() }))

const ahead = { branch: 'main', upstream: 'origin/main', ahead: 1, behind: 0, hasRemote: true }

function renderPendingPush(paths = ['/notes']) {
  const resolveRemoteStatusForVaultPath = vi.fn<() => Promise<GitRemoteStatus | null>>().mockResolvedValue(ahead)
  const loadModifiedFilesForVaultPath = vi.fn().mockResolvedValue([])
  const hook = renderHook(({ enabled, hasUnsavedChanges, hasPendingChanges }) => {
    const flow = useCommitFlow({
      vaultPath: paths[0],
      automaticVaultPaths: paths,
      savePending: vi.fn(),
      loadModifiedFiles: vi.fn(),
      loadModifiedFilesForVaultPath,
      resolveRemoteStatusForVaultPath,
      setToastMessage: vi.fn(),
    })
    return useAutoGit({
      enabled,
      hasPendingChanges,
      hasUnsavedChanges,
      isGitVault: true,
      idleThresholdSeconds: 1,
      inactiveThresholdSeconds: 1,
      refreshPendingChanges: vi.fn(),
      onCheckpoint: (_, retryPush) => flow.runAutomaticCheckpoint({ retryPush }),
    })
  }, { initialProps: { enabled: true, hasUnsavedChanges: false, hasPendingChanges: true } })
  return { ...hook, resolveRemoteStatusForVaultPath, loadModifiedFilesForVaultPath }
}

function note(vaultPath: string) {
  return { path: `${vaultPath}/a.md`, vaultPath, relativePath: 'a.md', status: 'modified' as const }
}

function renderMainApp(paths: string[], files: ReturnType<typeof note>[]) {
  const loadFiles = vi.fn(async (path: string) => files.filter(file => file.vaultPath === path))
  const hook = renderHook(({ paths, files, outgoing }) => useMainAppCommitFlow({
    activeGitRepositoryPaths: paths,
    automaticVaultPaths: paths,
    allGitModifiedFiles: files,
    commitModifiedFiles: [],
    resolvedPath: paths[0],
    automaticGitEnabled: true,
    isGitVault: true,
    appSave: { savePending: vi.fn() },
    vault: { unsavedPaths: new Set() },
    gitSurfaces: { remoteStatusForRepository: (path: string) => outgoing.includes(path) ? ahead : null },
    autoSync: {},
    settings: { autogit_enabled: true, autogit_idle_threshold_seconds: 1, autogit_inactive_threshold_seconds: 1 },
    loadModifiedFilesForRepository: loadFiles,
    refreshGitModifiedFiles: vi.fn(),
    refreshRemoteStatusForRepository: vi.fn().mockResolvedValue(ahead),
    setToastMessage: vi.fn(),
  } as Parameters<typeof useMainAppCommitFlow>[0]), { initialProps: { paths, files, outgoing: [] as string[] } })
  return { ...hook, loadFiles }
}

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

function result(status: GitPushResult['status']): GitPushResult {
  return { status, message: status }
}

describe('AutoGit push recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    push.mockReset().mockResolvedValue(result('ok'))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('retries an unchanged outgoing commit with backoff and stops on success', async () => {
    push.mockResolvedValueOnce(result('network_error')).mockResolvedValueOnce(result('network_error'))
    renderPendingPush()

    await advance(1_000)
    expect(push).toHaveBeenCalledTimes(1)
    await advance(29_999)
    expect(push).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(push).toHaveBeenCalledTimes(2)
    await advance(59_999)
    expect(push).toHaveBeenCalledTimes(2)
    await advance(1)
    expect(push).toHaveBeenCalledTimes(3)
    await advance(300_000)
    expect(push).toHaveBeenCalledTimes(3)
  })

  it('caps persistent failures at one attempt every five minutes', async () => {
    push.mockResolvedValue(result('network_error'))
    renderPendingPush()
    await advance(1_000)
    for (const [index, delay] of [30, 60, 120, 240, 300, 300].entries()) {
      await advance(delay * 1_000 - 1)
      expect(push).toHaveBeenCalledTimes(index + 1)
      await advance(1)
      expect(push).toHaveBeenCalledTimes(index + 2)
    }
  })

  it('only retries repositories that reported a network failure', async () => {
    push.mockResolvedValueOnce(result('auth_error')).mockResolvedValueOnce(result('network_error'))
    renderPendingPush(['/private', '/notes'])
    await advance(31_000)
    expect(push.mock.calls).toEqual([['/private'], ['/notes'], ['/notes']])
  })

  it('preserves retry targets through a slow multi-vault commit and status refresh', async () => {
    const paths = ['/private', '/notes']
    const files = paths.map(note)
    push.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(result('auth_error')), 5_000)))
      .mockResolvedValueOnce(result('network_error'))
    const { rerender, loadFiles } = renderMainApp(paths, files)
    await advance(1_000)
    expect(push.mock.calls).toEqual([['/private']])
    rerender({ paths, files: [files[1]], outgoing: [] })
    await advance(5_000)
    expect(push.mock.calls).toEqual([['/private'], ['/notes']])
    rerender({ paths, files: [], outgoing: [] })
    rerender({ paths, files: [], outgoing: paths })
    await advance(29_999)
    expect(push).toHaveBeenCalledTimes(2)
    await advance(1)
    expect(push.mock.calls).toEqual([['/private'], ['/notes'], ['/notes']])
    rerender({ paths, files: [], outgoing: ['/private'] })
    await advance(60_000)
    expect(push).toHaveBeenCalledTimes(3)
    expect(loadFiles).toHaveBeenCalledTimes(2)
  })

  it('starts a fresh checkpoint for a different vault during backoff', async () => {
    push.mockResolvedValueOnce(result('network_error'))
    const { rerender } = renderMainApp(['/notes'], [note('/notes')])
    await advance(1_000)
    rerender({ paths: ['/other'], files: [], outgoing: ['/other'] })
    await advance(31_000)
    expect(push.mock.calls).toEqual([['/notes'], ['/other']])
  })

  it.each([
    { ...ahead, behind: 1 },
    { ...ahead, ahead: 0 },
    { ...ahead, branch: 'feature' },
    { ...ahead, upstream: 'other/main' },
    { ...ahead, hasRemote: false },
  ])('checks the current branch and upstream before retrying (%j)', async status => {
    push.mockResolvedValueOnce(result('network_error'))
    const { resolveRemoteStatusForVaultPath } = renderPendingPush()
    await advance(1_000)
    resolveRemoteStatusForVaultPath.mockResolvedValue(status)
    await advance(60_000)
    expect(resolveRemoteStatusForVaultPath).toHaveReturnedTimes(3)
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('waits for saved edits and never commits new files as part of a retry', async () => {
    push.mockResolvedValueOnce(result('network_error'))
    const { rerender, loadModifiedFilesForVaultPath } = renderPendingPush()
    await advance(1_000)
    rerender({ enabled: true, hasUnsavedChanges: true, hasPendingChanges: true })
    await advance(30_000)
    expect(push).toHaveBeenCalledTimes(1)
    rerender({ enabled: true, hasUnsavedChanges: false, hasPendingChanges: true })
    await advance(1_000)
    expect(push).toHaveBeenCalledTimes(2)
    expect(loadModifiedFilesForVaultPath).toHaveBeenCalledTimes(1)
  })

  it('does not retry after AutoGit is disabled or the pending work disappears', async () => {
    push.mockResolvedValueOnce(result('network_error'))
    const { rerender } = renderPendingPush()
    await advance(1_000)
    rerender({ enabled: false, hasUnsavedChanges: false, hasPendingChanges: true })
    await advance(60_000)
    rerender({ enabled: true, hasUnsavedChanges: false, hasPendingChanges: false })
    await advance(60_000)
    expect(push).toHaveBeenCalledTimes(1)
  })

  it.each(['auth_error', 'rejected', 'no_remote', 'error'] as const)('leaves %s for the user', async status => {
    push.mockResolvedValue(result(status))
    renderPendingPush()
    await advance(120_000)
    expect(push).toHaveBeenCalledTimes(1)
  })
})
