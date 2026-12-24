import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act } from '@testing-library/react'
import type { VaultEntry } from '../types'
import type { useVaultLoader } from './useVaultLoader'
import {
  backendInvokeFn,
  mockEntries,
  renderVaultLoader,
  resetVaultLoaderBackend,
  tauriMockState,
} from './useVaultLoader.testFixtures'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}))

vi.mock('../mock-tauri', () => ({
  isTauri: () => tauriMockState.isTauri,
  mockInvoke: (cmd: string, args?: Record<string, unknown>) => backendInvokeFn(cmd, args),
}))

type VaultLoaderApi = ReturnType<typeof useVaultLoader>

const STALE_UNDEFINED_METADATA = {
  title: undefined,
  filename: undefined,
  aliases: undefined,
  outgoingLinks: undefined,
  relationships: undefined,
  properties: undefined,
  snippet: undefined,
}

const NORMALIZED_EMPTY_METADATA = {
  aliases: [],
  outgoingLinks: [],
  relationships: {},
  properties: {},
  snippet: '',
}

async function expectEntriesReferencePreserved(mutate: (loader: VaultLoaderApi) => void) {
  const { result } = await renderVaultLoader()
  const entriesBefore = result.current.entries

  act(() => { mutate(result.current) })

  expect(result.current.entries).toBe(entriesBefore)
  return result
}

describe('useVaultLoader', () => {
  beforeEach(() => {
    resetVaultLoaderBackend()
  })

  describe('addEntry', () => {
    it('prepends new entry', async () => {
      const { result } = await renderVaultLoader()
      const newEntry: VaultEntry = { ...mockEntries[0], path: '/vault/note/new.md', filename: 'new.md', title: 'New Note' }

      act(() => { result.current.addEntry(newEntry) })

      expect(result.current.entries).toHaveLength(2)
      expect(result.current.entries[0].title).toBe('New Note')
    })

    it('ignores duplicate entry with same path', async () => {
      const { result } = await renderVaultLoader()
      const newEntry: VaultEntry = { ...mockEntries[0], path: '/vault/note/new.md', filename: 'new.md', title: 'New Note' }

      act(() => {
        result.current.addEntry(newEntry)
        result.current.addEntry(newEntry)
      })

      expect(result.current.entries).toHaveLength(2)
    })
  })

  describe('removeEntry', () => {
    it('removes entry by path', async () => {
      const { result } = await renderVaultLoader()

      act(() => { result.current.removeEntry('/vault/note/hello.md') })

      expect(result.current.entries).toHaveLength(0)
    })

    it('is a no-op for non-existent paths', async () => {
      const result = await expectEntriesReferencePreserved((loader) => loader.removeEntry('/vault/note/nonexistent.md'))

      expect(result.current.entries).toHaveLength(1)
    })
  })

  describe('removeEntries', () => {
    it('removes multiple entries in one state update', async () => {
      const { result } = await renderVaultLoader()
      const secondEntry: VaultEntry = { ...mockEntries[0], path: '/vault/note/second.md', filename: 'second.md', title: 'Second' }

      act(() => {
        result.current.addEntry(secondEntry)
        result.current.removeEntries(['/vault/note/hello.md', '/vault/note/second.md'])
      })

      expect(result.current.entries).toHaveLength(0)
    })

    it('preserves entries reference when none of the paths exist', async () => {
      await expectEntriesReferencePreserved((loader) => loader.removeEntries(['/vault/note/nonexistent.md']))
    })
  })

  describe('updateEntry', () => {
    it('patches an existing entry by path', async () => {
      const { result } = await renderVaultLoader()

      act(() => { result.current.updateEntry('/vault/note/hello.md', { archived: true, status: 'Done' }) })

      expect(result.current.entries[0].archived).toBe(true)
      expect(result.current.entries[0].status).toBe('Done')
    })

    it('preserves entries reference when path does not exist (no-op)', async () => {
      await expectEntriesReferencePreserved((loader) => loader.updateEntry('/vault/note/nonexistent.md', { archived: true }))
    })

    it('keeps entry metadata safe when a stale reload patch has undefined fields', async () => {
      const { result } = await renderVaultLoader()

      act(() => {
        result.current.updateEntry('/vault/note/hello.md', STALE_UNDEFINED_METADATA as unknown as Partial<VaultEntry>)
      })

      expect(result.current.entries[0]).toEqual(expect.objectContaining({
        title: 'hello',
        filename: 'hello.md',
        ...NORMALIZED_EMPTY_METADATA,
      }))
    })
  })

  describe('replaceEntry', () => {
    it('replaces an entry path and metadata in place', async () => {
      const { result } = await renderVaultLoader()

      act(() => {
        result.current.replaceEntry('/vault/note/hello.md', {
          path: '/vault/note/renamed.md',
          filename: 'renamed.md',
          title: 'Renamed',
        })
      })

      expect(result.current.entries[0]).toEqual(expect.objectContaining({
        path: '/vault/note/renamed.md',
        filename: 'renamed.md',
        title: 'Renamed',
      }))
    })

    it('normalizes stale replacement metadata during reload-heavy note switching', async () => {
      const { result } = await renderVaultLoader()

      act(() => {
        result.current.replaceEntry('/vault/note/hello.md', {
          ...STALE_UNDEFINED_METADATA,
          path: '/vault/note/reloaded.md',
        } as unknown as Partial<VaultEntry> & { path: string })
      })

      expect(result.current.entries[0]).toEqual(expect.objectContaining({
        path: '/vault/note/reloaded.md',
        filename: 'reloaded.md',
        title: 'reloaded',
        ...NORMALIZED_EMPTY_METADATA,
      }))
    })

    it('preserves entries reference when the old path does not exist', async () => {
      await expectEntriesReferencePreserved((loader) => loader.replaceEntry('/vault/note/nonexistent.md', {
        path: '/vault/note/renamed.md',
        filename: 'renamed.md',
      }))
    })
  })
})
