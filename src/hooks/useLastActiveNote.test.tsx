import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_STORAGE_KEYS } from '../constants/appStorage'
import type { VaultEntry } from '../types'
import { useLastActiveNote } from './useLastActiveNote'

const markStartupPhase = vi.hoisted(() => vi.fn())

vi.mock('../lib/startupPerformance', () => ({ markStartupPhase }))

const storage = (() => {
  let values: Record<string, string> = {}
  return {
    clear: () => { values = {} },
    getItem: (key: string) => values[key] ?? null,
    keys: () => Object.keys(values),
    removeItem: (key: string) => { delete values[key] },
    setItem: (key: string, value: string) => { values[key] = value },
  }
})()

const storedEntry = { path: '/vault/topic/dev.md' } as VaultEntry

describe('useLastActiveNote', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    storage.clear()
    vi.stubGlobal('localStorage', storage)
  })

  it('waits for the vault scan before restoring the stored note', async () => {
    storage.setItem(APP_STORAGE_KEYS.lastActiveNotePath, storedEntry.path)
    const openNote = vi.fn(async () => {})
    const { rerender } = renderHook(
      ({ entries, isVaultLoading }) => useLastActiveNote({
        activeTabPath: null,
        enabled: true,
        entries,
        isVaultLoading,
        openNote,
      }),
      { initialProps: { entries: [] as VaultEntry[], isVaultLoading: false } },
    )

    rerender({ entries: [], isVaultLoading: true })
    await act(async () => vi.runAllTimers())
    expect(openNote).not.toHaveBeenCalled()

    rerender({ entries: [storedEntry], isVaultLoading: false })
    await act(async () => vi.runAllTimers())
    expect(openNote).toHaveBeenCalledWith(storedEntry)
    expect(markStartupPhase).toHaveBeenCalledWith('last_active_note_restore_started')
    expect(markStartupPhase).toHaveBeenCalledWith('last_active_note_restored')
  })

  it('clears a stored note that is missing after the vault scan', async () => {
    storage.setItem(APP_STORAGE_KEYS.lastActiveNotePath, '/vault/deleted.md')
    const { rerender } = renderHook(
      ({ isVaultLoading }) => useLastActiveNote({
        activeTabPath: null,
        enabled: true,
        entries: [],
        isVaultLoading,
        openNote: vi.fn(async () => {}),
      }),
      { initialProps: { isVaultLoading: true } },
    )

    rerender({ isVaultLoading: false })
    await act(async () => vi.runAllTimers())
    expect(storage.getItem(APP_STORAGE_KEYS.lastActiveNotePath)).toBeNull()
  })

  it('persists later note selections', async () => {
    const { rerender } = renderHook(
      ({ activeTabPath }) => useLastActiveNote({
        activeTabPath,
        enabled: true,
        entries: [],
        isVaultLoading: false,
        openNote: vi.fn(async () => {}),
      }),
      { initialProps: { activeTabPath: null as string | null } },
    )

    await act(async () => vi.runAllTimers())
    rerender({ activeTabPath: storedEntry.path })
    expect(storage.getItem(APP_STORAGE_KEYS.lastActiveNotePath)).toBe(storedEntry.path)
  })

  it('leaves main-window state untouched when restoration is disabled', async () => {
    storage.setItem(APP_STORAGE_KEYS.lastActiveNotePath, storedEntry.path)

    renderHook(() => useLastActiveNote({
      activeTabPath: '/vault/project/test.md',
      enabled: false,
      entries: [],
      isVaultLoading: false,
      openNote: vi.fn(async () => {}),
    }))
    await act(async () => vi.runAllTimers())

    expect(storage.getItem(APP_STORAGE_KEYS.lastActiveNotePath)).toBe(storedEntry.path)
  })

  it('puts no other note in place of one that is gone', async () => {
    storage.setItem(APP_STORAGE_KEYS.lastActiveNotePath, storedEntry.path)
    const openNote = vi.fn(async () => {})
    const { result } = renderHook(() => useLastActiveNote({
      activeTabPath: null,
      enabled: true,
      entries: [storedEntry],
      fallbackEntry: (entries) => entries.at(0),
      isVaultLoading: false,
      openNote,
      preferredEntry: () => null,
    }))
    await act(async () => vi.runAllTimers())

    expect(openNote).not.toHaveBeenCalled()
    expect(result.current).toBe(true)
  })

  describe('a note that has to be asked for (TOL-671)', () => {
    const askedFor = { path: '/vault/newer.md' } as VaultEntry

    function startAsking() {
      storage.setItem(APP_STORAGE_KEYS.lastActiveNotePath, storedEntry.path)
      let resolve!: (entry: VaultEntry | null) => void
      const search = new Promise<VaultEntry | null>((found) => { resolve = found })
      const openNote = vi.fn(async () => {})
      const view = renderHook(
        ({ activeTabPath }) => useLastActiveNote({
          activeTabPath,
          enabled: true,
          entries: [storedEntry],
          isVaultLoading: false,
          openNote,
          preferredEntry: () => search,
        }),
        { initialProps: { activeTabPath: null as string | null } },
      )
      const answer = (entry: VaultEntry | null) => act(async () => { resolve(entry) })
      return { ...view, answer, openNote }
    }

    it('opens once it is found, and nothing before', async () => {
      const { answer, openNote, result } = startAsking()
      await act(async () => vi.runAllTimers())
      expect(openNote).not.toHaveBeenCalled()
      expect(result.current).toBe(false)

      await answer(askedFor)
      expect(openNote).toHaveBeenCalledExactlyOnceWith(askedFor)
      expect(result.current).toBe(true)
    })

    it('leaves nothing open when it is not found', async () => {
      const { answer, openNote, result } = startAsking()
      await act(async () => vi.runAllTimers())
      await answer(null)
      expect(openNote).not.toHaveBeenCalled()
      expect(result.current).toBe(true)
    })

    it('leaves the note open that was opened meanwhile', async () => {
      const { answer, openNote, rerender, result } = startAsking()
      await act(async () => vi.runAllTimers())
      rerender({ activeTabPath: '/vault/chosen.md' })
      await answer(askedFor)
      expect(openNote).not.toHaveBeenCalled()
      expect(result.current).toBe(true)
      expect(storage.getItem(APP_STORAGE_KEYS.lastActiveNotePath)).toBe('/vault/chosen.md')
    })
  })

  describe('per vault (TOL-637)', () => {
    const openedNote = { path: 'shared.md' } as VaultEntry

    async function openIn(path: string) {
      window.history.replaceState(null, '', path)
      const openNote = vi.fn(async () => {})
      const { rerender } = renderHook(
        ({ activeTabPath }) => useLastActiveNote({
          activeTabPath,
          enabled: true,
          entries: [storedEntry, openedNote],
          fallbackEntry: (entries) => entries.at(-1),
          isVaultLoading: false,
          openNote,
        }),
        { initialProps: { activeTabPath: null as string | null } },
      )
      await act(async () => vi.runAllTimers())
      rerender({ activeTabPath: openedNote.path })
      return openNote
    }

    beforeEach(() => { storage.setItem(APP_STORAGE_KEYS.lastActiveNotePath, storedEntry.path) })
    afterEach(() => { window.history.replaceState(null, '', '/') })

    it('opens the given entry when no last note is known', async () => {
      storage.clear()
      expect(await openIn('/')).toHaveBeenCalledWith(openedNote)
    })

    it('remembers the note of someone else\'s vault apart from the own one', async () => {
      expect(await openIn('/vaults/v_1/')).toHaveBeenCalledWith(openedNote)

      expect(storage.getItem(APP_STORAGE_KEYS.lastActiveNotePath)).toBe(storedEntry.path)
      expect(storage.getItem(`${APP_STORAGE_KEYS.lastActiveNotePath}/vaults/v_1`)).toBe(openedNote.path)
    })

    it('keeps nothing of what was read through a public link', async () => {
      expect(await openIn('/links/l_1.sig/')).toHaveBeenCalledWith(openedNote)

      expect(storage.keys()).toEqual([APP_STORAGE_KEYS.lastActiveNotePath])
      expect(storage.getItem(APP_STORAGE_KEYS.lastActiveNotePath)).toBe(storedEntry.path)
    })
  })
})
