import { expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { VaultEntry, ModifiedFile, GitCommit } from '../types'
import { useVaultLoader } from './useVaultLoader'

export const mockEntries: VaultEntry[] = [
  {
    path: '/vault/note/hello.md', filename: 'hello.md', title: 'Hello',
    isA: 'Note', aliases: [], belongsTo: [], relatedTo: [],
    status: 'Active',
    archived: false,
    modifiedAt: 1700000000, createdAt: 1700000000, fileSize: 100,
    snippet: '', wordCount: 0, relationships: {}, icon: null, color: null, order: null, template: null, sort: null, outgoingLinks: [],
    sidebarLabel: null, view: null, visible: null, organized: false, favorite: false, favoriteIndex: null,
    listPropertiesDisplay: [], properties: {}, hasH1: false,
  },
]

const mockContent: Record<string, string> = {
  '/vault/note/hello.md': '---\ntitle: Hello\n---\n\n# Hello\n',
}

export const mockModifiedFiles: ModifiedFile[] = [
  { path: '/vault/note/hello.md', relativePath: 'note/hello.md', status: 'modified' },
]

const mockGitHistory: GitCommit[] = [
  { hash: 'abc1234567', shortHash: 'abc1234', message: 'initial commit', author: 'luca', date: 1700000000 },
]

type MockCommandHandler = (args?: Record<string, unknown>) => unknown
type MockCommandResponse = () => Promise<unknown>
export type MockInvoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>

const defaultMockHandlers: Record<string, MockCommandHandler> = {
  list_vault: () => mockEntries,
  reload_vault: () => mockEntries,
  get_all_content: () => mockContent,
  get_modified_files: () => mockModifiedFiles,
  get_file_history: () => mockGitHistory,
  get_file_diff: () => '--- a/note.md\n+++ b/note.md',
  get_file_diff_at_commit: (args) => `diff for ${(args as Record<string, string>)?.commitHash}`,
  git_commit: () => 'committed',
  git_push: () => ({ status: 'ok', message: 'Pushed to remote' }),
}

export function defaultMockInvoke(cmd: string, args?: Record<string, unknown>) {
  const handler = Reflect.get(defaultMockHandlers, cmd) as ((args?: Record<string, unknown>) => unknown) | undefined
  return Promise.resolve(handler ? handler(args) : null)
}

export const tauriMockState = { isTauri: false }
export const backendInvokeFn = vi.fn(defaultMockInvoke)
export const EMPTY_ARRAY_COMMANDS = new Set(['get_modified_files', 'list_vault_folders', 'list_views'])

export function isVaultLoadCommand(cmd: string) {
  return cmd === 'list_vault' || cmd === 'reload_vault'
}

interface VaultLoaderMockOptions {
  entries?: VaultEntry[]
  modifiedFiles?: ModifiedFile[]
  pushResult?: { status: string; message: string }
  failHistory?: boolean
}

function vaultLoaderMockResponses(options: VaultLoaderMockOptions): Map<string, MockCommandResponse> {
  const entries = options.entries ?? mockEntries
  const modifiedFiles = options.modifiedFiles ?? mockModifiedFiles
  const responses = new Map<string, MockCommandResponse>([
    ['list_vault', () => Promise.resolve(entries)],
    ['reload_vault', () => Promise.resolve(entries)],
    ['get_modified_files', () => Promise.resolve(modifiedFiles)],
    ['list_vault_folders', () => Promise.resolve([])],
    ['list_views', () => Promise.resolve([])],
  ])
  if (options.failHistory) responses.set('get_file_history', () => Promise.reject(new Error('fail')))
  const { pushResult } = options
  if (pushResult) responses.set('git_push', () => Promise.resolve(pushResult))
  return responses
}

export function buildVaultLoaderMock(options: VaultLoaderMockOptions = {}) {
  const responses = vaultLoaderMockResponses(options)
  return ((cmd: string, args?: Record<string, unknown>) => {
    const response = responses.get(cmd)
    return response ? response() : defaultMockInvoke(cmd, args)
  }) as typeof defaultMockInvoke
}

interface CachedStartupEntries {
  cachedPath: string
  freshPath: string
  metadata?: Partial<VaultEntry>
}

export function entryAt(path: string, metadata: Partial<VaultEntry> = {}): VaultEntry {
  return {
    ...mockEntries[0],
    path,
    filename: path.split('/').pop() ?? 'note.md',
    ...metadata,
  }
}

export function mockCachedStartupEntries({ cachedPath, freshPath, metadata = {} }: CachedStartupEntries) {
  backendInvokeFn.mockImplementation(((cmd: string) => {
    if (cmd === 'list_vault') return Promise.resolve([entryAt(cachedPath, { title: 'Cached', ...metadata })])
    if (cmd === 'reload_vault') return Promise.resolve([entryAt(freshPath, { title: 'Fresh', ...metadata })])
    if (EMPTY_ARRAY_COMMANDS.has(cmd)) return Promise.resolve([])
    return Promise.resolve(null)
  }) as typeof defaultMockInvoke)
}

export function buildReloadVaultPathMock(loads: Map<string, Promise<VaultEntry[]>>) {
  return ((cmd: string, args?: Record<string, unknown>) => {
    const path = typeof args?.path === 'string' ? args.path : undefined
    if (cmd === 'reload_vault' && path) return loads.get(path) ?? Promise.resolve([])
    if (EMPTY_ARRAY_COMMANDS.has(cmd)) return Promise.resolve([])
    return Promise.resolve(null)
  }) as typeof defaultMockInvoke
}

export function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

type VaultLoaderHookResult = ReturnType<typeof renderHook<ReturnType<typeof useVaultLoader>, undefined>>['result']

export async function waitForEntries(result: VaultLoaderHookResult, length = 1) {
  await waitFor(() => {
    expect(result.current.entries).toHaveLength(length)
  })
}

export async function waitForModifiedFiles(result: VaultLoaderHookResult, length = 1) {
  await waitFor(() => {
    expect(result.current.modifiedFiles).toHaveLength(length)
  })
}

/** Render the vault loader hook and wait for initial data to load. */
export async function renderVaultLoader() {
  const hook = renderHook(() => useVaultLoader('/vault'))
  await waitForEntries(hook.result)
  return hook
}

export async function enableTauriMode() {
  tauriMockState.isTauri = true
  const tauri = await import('@tauri-apps/api/core')
  vi.mocked(tauri.invoke).mockImplementation((command: string, args?: unknown) =>
    backendInvokeFn(command, args as Record<string, unknown> | undefined),
  )
}

export function resetVaultLoaderBackend(defaultInvoke: MockInvoke = defaultMockInvoke) {
  tauriMockState.isTauri = false
  backendInvokeFn.mockReset()
  backendInvokeFn.mockImplementation(defaultInvoke)
  window.history.replaceState({}, '', '/')
}

export const resolved = (value: unknown): MockCommandResponse => () => Promise.resolve(value)
export const rejected = (error: unknown): MockCommandResponse => () => Promise.reject(error)
const resolveNull: MockInvoke = () => Promise.resolve(null)

/** Build a backend mock that answers known commands and falls back for the rest. */
export function commandMock(
  responses: ReadonlyArray<readonly [string, MockCommandResponse]>,
  fallback: MockInvoke = resolveNull,
): MockInvoke {
  const responseMap = new Map(responses)
  return (cmd, args) => {
    const response = responseMap.get(cmd)
    return response ? response() : fallback(cmd, args)
  }
}

/** Fall back to the default handlers without forwarding command args. */
export const defaultCommandFallback: MockInvoke = (cmd) => defaultMockInvoke(cmd)
