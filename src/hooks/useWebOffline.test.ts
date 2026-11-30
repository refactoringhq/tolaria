import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { keepOfflineEdit, resetOfflineEditsForTests, settleOfflineEdit } from '../lib/offline/offlineEdits'
import { memoryOfflineEditStorage } from '../lib/offline/offlineEditStorage.testUtils'
import { replayOfflineEdits } from '../lib/offline/offlineEditReplay'
import { useOfflineConflictCopy, useOfflineEditPending } from './useWebOffline'

beforeEach(() => {
  resetOfflineEditsForTests(memoryOfflineEditStorage())
})

describe('offline outbox hooks (TOL-422)', () => {
  it('follows whether the note still waits for its offline edit to be sent', async () => {
    const { result } = renderHook(() => useOfflineEditPending('a.md'))
    expect(result.current).toBe(false)
    await act(() => keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' }))
    expect(result.current).toBe(true)
    await act(() => settleOfflineEdit({ path: 'a.md', content: 'one' }, 'rev-2'))
    expect(result.current).toBe(false)
    expect(renderHook(() => useOfflineEditPending(null)).result.current).toBe(false)
  })

  it('names the conflict copy a sent edit became', async () => {
    const { result } = renderHook(() => useOfflineConflictCopy())
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' })
    await act(async () => {
      await replayOfflineEdits({
        files: { write: async () => ({ status: 'conflict', current: null, copyPath: 'a (conflict 2026-11-29 2300).md' }) },
        isLive: () => false,
      })
    })
    expect(result.current).toBe('a (conflict 2026-11-29 2300).md')
  })
})
