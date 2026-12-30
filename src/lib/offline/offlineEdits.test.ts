import { beforeEach, describe, expect, it, vi } from 'vitest'
import { leaveHostedFront, openHostedFront, setAccountCookie } from '../account/account.testUtils'
import { forgetPage, pageAccount, resetPagePersonForTests } from '../account/pagePerson'
import {
  clearOfflineEdits,
  countOfflineEdits,
  dismissRejectedOfflineEdit,
  type OfflineEdit,
  keepOfflineEdit,
  loadOfflineEdits,
  offlineEdit,
  offlineEdits,
  offlineEditsVersion,
  refreshOfflineEdits,
  rejectOfflineEdit,
  rejectedOfflineEdits,
  resetOfflineEditsForTests,
  settleOfflineEdit,
  subscribeOfflineEdits,
} from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'

let storage = memoryOfflineEditStorage()

beforeEach(() => {
  storage = memoryOfflineEditStorage()
  resetOfflineEditsForTests(storage)
})

describe('the offline outbox (TOL-422)', () => {
  it('keeps the latest content on the base of the first offline edit', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'a.md', content: 'two', baseRevision: 'rev-2' })
    expect(offlineEdit('a.md')).toEqual({ path: 'a.md', content: 'two', baseRevision: 'rev-1', live: false })
    expect(storage.stored).toEqual([offlineEdit('a.md')])
  })

  it('is still there after a reload', async () => {
    await keepOfflineEdit({ path: 'new.md', content: '# New', baseRevision: null })
    resetOfflineEditsForTests(storage)
    expect(offlineEdit('new.md')).toBeUndefined()
    await loadOfflineEdits()
    expect(offlineEdits()).toEqual([{ path: 'new.md', content: '# New', baseRevision: null, live: false }])
  })

  it('lets an edit made before the stored outbox was read win over the stored one', async () => {
    resetOfflineEditsForTests(memoryOfflineEditStorage([{ path: 'a.md', content: 'old', baseRevision: 'rev-1', live: false }]))
    await keepOfflineEdit({ path: 'a.md', content: 'new', baseRevision: 'rev-9' })
    expect(offlineEdit('a.md')).toMatchObject({ content: 'new', baseRevision: 'rev-1' })
  })

  it('stays live only while every edit was typed into a live document', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1', live: true })
    expect(offlineEdit('a.md')?.live).toBe(true)
    await keepOfflineEdit({ path: 'a.md', content: 'two', baseRevision: 'rev-1' })
    expect(offlineEdit('a.md')?.live).toBe(false)
  })

  it('forgets a sent edit, and rebases one typed again meanwhile', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'sent', baseRevision: 'rev-1' })
    await settleOfflineEdit({ path: 'a.md', content: 'sent' }, 'rev-2')
    expect(offlineEdit('a.md')).toBeUndefined()

    await keepOfflineEdit({ path: 'b.md', content: 'typed later', baseRevision: 'rev-1' })
    await settleOfflineEdit({ path: 'b.md', content: 'sent' }, 'rev-2')
    expect(offlineEdit('b.md')).toMatchObject({ content: 'typed later', baseRevision: 'rev-2' })

    await settleOfflineEdit({ path: 'b.md', content: 'sent' }, null)
    expect(offlineEdit('b.md')).toMatchObject({ baseRevision: 'rev-2' })
    await settleOfflineEdit({ path: 'missing.md', content: 'x' }, 'rev-3')
    expect(offlineEdit('missing.md')).toBeUndefined()
  })

  it('tells subscribers about every change, and clears everything when the account leaves', async () => {
    await loadOfflineEdits()
    const listener = vi.fn()
    const stop = subscribeOfflineEdits(listener)
    const before = offlineEditsVersion()
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: null })
    await clearOfflineEdits()
    stop()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(offlineEditsVersion()).toBe(before + 2)
    expect(offlineEdits()).toEqual([])
    expect(storage.stored).toEqual([])
  })

  it('never brings back edits a read started before the account left', async () => {
    let finishRead: (edits: OfflineEdit[]) => void = () => {}
    const stored: OfflineEdit = { path: 'old.md', content: 'previous account', baseRevision: 'rev-1', live: false }
    resetOfflineEditsForTests({
      durable: true,
      load: () => new Promise((resolve) => { finishRead = resolve }),
      count: async () => 0,
      update: async () => undefined,
      clear: async () => {},
    })
    const read = loadOfflineEdits()
    await clearOfflineEdits()
    finishRead([stored])
    await read
    await loadOfflineEdits()
    expect(offlineEdits()).toEqual([])
  })

  it('keeps nothing more for somebody who has logged out, however late an edit comes (TOL-639)', async () => {
    openHostedFront()
    setAccountCookie('u_nora')
    resetPagePersonForTests()
    expect(pageAccount()).toBe('u_nora')
    setAccountCookie('none')
    await keepOfflineEdit({ path: 'a.md', content: 'typed a moment ago', baseRevision: 'rev-1' })
    expect(offlineEdits()).toEqual([])
    expect(await storage.count()).toBe(0)
    leaveHostedFront()
    resetPagePersonForTests()
  })

  it('takes nothing more in while the vault it was typed into is forgotten here (TOL-676)', async () => {
    const edit = { path: 'a.md', content: 'typed into the old vault', baseRevision: 'rev-1' }
    // The page learns that its vault is gone just as the edit gets to the storage.
    resetOfflineEditsForTests({
      ...storage,
      update: (key, change) => {
        forgetPage()
        return storage.update(key, change)
      },
    })
    await keepOfflineEdit(edit)
    expect(offlineEdits()).toEqual([])
    expect(await storage.count()).toBe(0)

    resetPagePersonForTests()
    resetOfflineEditsForTests(storage)
    await keepOfflineEdit(edit)
    expect(await storage.count()).toBe(1)
  })

  it('keeps working in memory when storage fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    resetOfflineEditsForTests({
      durable: true,
      load: () => Promise.reject(new Error('blocked')),
      count: () => Promise.reject(new Error('blocked')),
      update: () => Promise.reject(new Error('blocked')),
      clear: async () => {},
    })
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: null })
    await keepOfflineEdit({ path: 'a.md', content: 'two', baseRevision: 'rev-2' })
    await refreshOfflineEdits()
    expect(offlineEdit('a.md')).toMatchObject({ content: 'two', baseRevision: null })
    expect(await countOfflineEdits()).toBe(1)
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it('counts what only this device has: refused edits and other vaults too', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'refused', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'b.md', content: 'waiting', baseRevision: 'rev-1' })
    await rejectOfflineEdit('a.md')
    expect(await countOfflineEdits()).toBe(2)

    resetOfflineEditsForTests({ ...storage, count: async () => 3 })
    expect(await countOfflineEdits()).toBe(3)
  })

  it('keeps a refused edit apart, across a reload, until the user dismisses it', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'refused', baseRevision: 'rev-1' })
    await rejectOfflineEdit('a.md')
    await rejectOfflineEdit('missing.md')
    expect(offlineEdit('a.md')).toBeUndefined()

    resetOfflineEditsForTests(storage)
    await loadOfflineEdits()
    expect(offlineEdits()).toEqual([])
    const [refused] = rejectedOfflineEdits()
    expect(refused).toMatchObject({ path: 'a.md', content: 'refused', baseRevision: 'rev-1', live: false })

    await dismissRejectedOfflineEdit(refused.rejectedId ?? '')
    await dismissRejectedOfflineEdit(refused.rejectedId ?? '')
    expect(rejectedOfflineEdits()).toEqual([])
    expect(storage.stored).toEqual([])
  })

  it('keeps every refusal of the same note', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'first', baseRevision: 'rev-1' })
    await rejectOfflineEdit('a.md')
    await keepOfflineEdit({ path: 'a.md', content: 'second', baseRevision: 'rev-1' })
    await rejectOfflineEdit('a.md')
    expect(rejectedOfflineEdits().map((edit) => edit.content)).toEqual(['first', 'second'])
  })

  it('lets a refused edit go with everything else when the account leaves', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'refused', baseRevision: 'rev-1' })
    await rejectOfflineEdit('a.md')
    await clearOfflineEdits()
    expect(rejectedOfflineEdits()).toEqual([])
  })
})
