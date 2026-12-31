import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { leaveHostedFront, NORA, openHostedFront } from '../lib/account/account.testUtils'
import { resetAccountForTests } from '../lib/account/accountStore'
import { keepOfflineEdit, resetOfflineEditsForTests, settleOfflineEdit } from '../lib/offline/offlineEdits'
import { memoryOfflineEditStorage } from '../lib/offline/offlineEditStorage.testUtils'
import { replayOfflineEdits } from '../lib/offline/offlineEditReplay'
import { useOfflineConflictCopy, useOfflineEditPending, useUnsentChanges, useWebDisconnected } from './useWebOffline'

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
        isInStep: () => false,
      })
    })
    expect(result.current).toBe('a (conflict 2026-11-29 2300).md')
  })
})

describe('when the session has ended (TOL-639)', () => {
  afterEach(() => {
    resetAccountForTests()
    leaveHostedFront()
  })

  it('counts what waits for the person, and nothing while their session holds', async () => {
    openHostedFront()
    resetAccountForTests({ status: 'ready', account: NORA })
    const { result } = renderHook(() => useUnsentChanges())
    await act(() => keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' }))
    expect(result.current).toBeNull()
    act(() => resetAccountForTests({ status: 'logged_out', account: NORA }))
    expect(result.current).toBe(1)
    await act(() => keepOfflineEdit({ path: 'b.md', content: 'two', baseRevision: 'rev-1' }))
    expect(result.current).toBe(2)
  })

  it('counts an ended session like a lost network, until the person is back', () => {
    openHostedFront()
    const { result } = renderHook(() => useWebDisconnected())
    expect(result.current).toBe(false)
    act(() => resetAccountForTests({ status: 'logged_out', account: NORA }))
    expect(result.current).toBe(true)
    act(() => resetAccountForTests({ status: 'ready', account: NORA }))
    expect(result.current).toBe(false)
  })
})
