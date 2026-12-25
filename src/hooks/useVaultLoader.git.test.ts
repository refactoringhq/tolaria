import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { ModifiedFile, GitCommit } from '../types'
import { useVaultLoader } from './useVaultLoader'
import {
  backendInvokeFn,
  buildVaultLoaderMock,
  createDeferred,
  type MockInvoke,
  enableTauriMode,
  isVaultLoadCommand,
  mockEntries,
  mockModifiedFiles,
  renderVaultLoader,
  resetVaultLoaderBackend,
  tauriMockState,
  waitForEntries,
  waitForModifiedFiles,
} from './useVaultLoader.testFixtures'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}))

vi.mock('../mock-tauri', () => ({
  isTauri: () => tauriMockState.isTauri,
  mockInvoke: (cmd: string, args?: Record<string, unknown>) => backendInvokeFn(cmd, args),
}))

describe('useVaultLoader', () => {
  beforeEach(() => {
    resetVaultLoaderBackend()
  })

  describe('loadGitHistory', () => {
    it('returns git commits for a file', async () => {
      const { result } = await renderVaultLoader()

      let history: GitCommit[] = []
      await act(async () => {
        history = await result.current.loadGitHistory('/vault/note/hello.md')
      })

      expect(history).toHaveLength(1)
      expect(history[0].shortHash).toBe('abc1234')
    })

    it('returns empty array on error', async () => {
      backendInvokeFn.mockImplementation(buildVaultLoaderMock({
        entries: [],
        modifiedFiles: [],
        failHistory: true,
      }))

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const { result } = renderHook(() => useVaultLoader('/vault'))

      let history: GitCommit[] = []
      await act(async () => {
        history = await result.current.loadGitHistory('/vault/note/hello.md')
      })

      expect(history).toEqual([])
      warnSpy.mockRestore()
    })
  })

  describe('loadDiff', () => {
    it('returns diff string for a file', async () => {
      const { result } = await renderVaultLoader()

      let diff = ''
      await act(async () => {
        diff = await result.current.loadDiff('/vault/note/hello.md')
      })

      expect(diff).toContain('--- a/note.md')
    })
  })

  describe('loadDiffAtCommit', () => {
    it('returns diff for a specific commit', async () => {
      const { result } = await renderVaultLoader()

      let diff = ''
      await act(async () => {
        diff = await result.current.loadDiffAtCommit('/vault/note/hello.md', 'abc1234')
      })

      expect(diff).toBe('diff for abc1234')
    })
  })

  describe('commitAndPush', () => {
    it('commits and pushes in mock mode', async () => {
      const { result } = await renderVaultLoader()

      let response: { status: string; message: string } = { status: '', message: '' }
      await act(async () => {
        response = await result.current.commitAndPush('test commit')
      })

      expect(response.status).toBe('ok')
    })

    it('commits and pushes through the Tauri invoke path', async () => {
      await enableTauriMode()
      const { result } = renderHook(() => useVaultLoader('/vault'))

      await waitForEntries(result)

      let response: { status: string; message: string } = { status: '', message: '' }
      await act(async () => {
        response = await result.current.commitAndPush('tauri commit')
      })

      expect(response.status).toBe('ok')
      expect(backendInvokeFn).toHaveBeenCalledWith('git_commit', {
        vaultPath: '/vault',
        message: 'tauri commit',
      })
      expect(backendInvokeFn).toHaveBeenCalledWith('git_push', {
        vaultPath: '/vault',
      })
    })

    it.each([
      {
        name: 'returns rejected status when push is rejected',
        pushResult: { status: 'rejected', message: 'Push rejected: remote has new commits. Pull first, then push.' },
        expectedStatus: 'rejected',
        expectedMessage: 'Pull first',
      },
      {
        name: 'returns network error status on network failure',
        pushResult: { status: 'network_error', message: 'Push failed: network error. Check your connection and try again.' },
        expectedStatus: 'network_error',
        expectedMessage: 'network error',
      },
    ])('$name', async ({ pushResult, expectedStatus, expectedMessage }) => {
      backendInvokeFn.mockImplementation(buildVaultLoaderMock({
        modifiedFiles: [],
        pushResult,
      }))

      const { result } = await renderVaultLoader()

      let response: { status: string; message: string } = { status: '', message: '' }
      await act(async () => {
        response = await result.current.commitAndPush('test commit')
      })

      expect(response.status).toBe(expectedStatus)
      expect(response.message).toContain(expectedMessage)
    })
  })

  describe('loadModifiedFiles', () => {
    it('coalesces overlapping modified-file refreshes while git status is in flight', async () => {
      const firstStatus = createDeferred<ModifiedFile[]>()
      const secondStatus = createDeferred<ModifiedFile[]>()
      let statusCalls = 0
      backendInvokeFn.mockImplementation(((cmd: string) => {
        if (isVaultLoadCommand(cmd)) return Promise.resolve(mockEntries)
        if (cmd === 'list_vault_folders' || cmd === 'list_views') return Promise.resolve([])
        if (cmd === 'get_modified_files') {
          statusCalls += 1
          return statusCalls === 1 ? firstStatus.promise : secondStatus.promise
        }
        return Promise.resolve(null)
      }) as MockInvoke)

      const { result } = renderHook(() => useVaultLoader('/vault'))
      await waitForEntries(result)

      await act(async () => {
        void result.current.loadModifiedFiles()
        void result.current.loadModifiedFiles()
        await Promise.resolve()
      })

      expect(statusCalls).toBe(1)

      await act(async () => {
        firstStatus.resolve([])
        await Promise.resolve()
      })

      await waitFor(() => {
        expect(statusCalls).toBe(2)
      })

      await act(async () => {
        secondStatus.resolve(mockModifiedFiles)
        await Promise.resolve()
      })

      await waitForModifiedFiles(result)
    })

    it('refreshes modified files list', async () => {
      let statusCalls = 0
      backendInvokeFn.mockImplementation(((cmd: string) => {
        if (isVaultLoadCommand(cmd)) return Promise.resolve(mockEntries)
        if (cmd === 'list_vault_folders' || cmd === 'list_views') return Promise.resolve([])
        if (cmd === 'get_modified_files') {
          statusCalls += 1
          return Promise.resolve(statusCalls === 1 ? [] : mockModifiedFiles)
        }
        return Promise.resolve(null)
      }) as MockInvoke)

      const { result } = renderHook(() => useVaultLoader('/vault'))
      await waitForEntries(result)
      await waitFor(() => {
        expect(statusCalls).toBe(1)
      })

      await act(async () => {
        await result.current.loadModifiedFiles()
      })

      await waitForModifiedFiles(result)
      expect(statusCalls).toBe(2)
    })

    it('captures backend errors when modified files cannot be loaded', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      backendInvokeFn.mockImplementation(((cmd: string) => {
        if (isVaultLoadCommand(cmd)) return Promise.resolve(mockEntries)
        if (cmd === 'get_modified_files') return Promise.reject('git unavailable')
        if (cmd === 'list_vault_folders') return Promise.resolve([])
        if (cmd === 'list_views') return Promise.resolve([])
        return Promise.resolve(null)
      }) as MockInvoke)

      const { result } = renderHook(() => useVaultLoader('/vault'))

      await waitFor(() => {
        expect(result.current.modifiedFiles).toEqual([])
        expect(result.current.modifiedFilesError).toBe('git unavailable')
      })
      expect(warnSpy).toHaveBeenCalledWith('Failed to load modified files:', 'git unavailable')

      warnSpy.mockRestore()
    })
  })
})
