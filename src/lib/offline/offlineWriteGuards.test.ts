import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runFrontmatterAndApply } from '../../hooks/frontmatterOps'
import { persistContent } from '../../hooks/useSaveNote'
import { mockInvoke } from '../../mock-tauri'
import { MOCK_CONTENT } from '../../mock-tauri/mock-content'
import { leaveHostedFront, NORA, openHostedFront, stubFront } from '../account/account.testUtils'
import { isLoggedOut, refreshAccount, resetAccountForTests } from '../account/accountStore'
import { autoRenameRemoteNote, createRemoteNote, deleteRemoteNotes } from '../remoteNotes'
import { offlineEdit, resetOfflineEditsForTests } from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'
import { rememberLoadedNote } from './noteRevisions'

type RemoteWindow = Window & { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

const NOTE = Object.keys(MOCK_CONTENT)[0]

function mockNote(): string | undefined {
  return Reflect.get(MOCK_CONTENT, NOTE) as string | undefined
}

function goOfflineOnTheWeb(): void {
  const remote = window as RemoteWindow
  remote.TOLARIA_REMOTE_URL = 'https://server.test'
  remote.TOLARIA_REMOTE_TOKEN = 'token'
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
}

function frontmatterCallbacks() {
  return { updateTab: vi.fn(), updateEntry: vi.fn(), cacheContent: vi.fn(), toast: vi.fn() }
}

afterEach(() => {
  const remote = window as RemoteWindow
  delete remote.TOLARIA_REMOTE_URL
  delete remote.TOLARIA_REMOTE_TOKEN
  vi.restoreAllMocks()
})

describe('offline on the web, only note bodies and new notes are kept to send later (TOL-198, TOL-422)', () => {
  it('refuses to save a note body', async () => {
    goOfflineOnTheWeb()
    await expect(mockInvoke('save_note_content', { path: NOTE, content: '# Changed' })).rejects.toThrow('offline')
    expect(mockNote()).not.toBe('# Changed')
  })

  it('keeps a saved note body on the device, based on the revision the editor opened it at (TOL-422)', async () => {
    resetOfflineEditsForTests(memoryOfflineEditStorage())
    goOfflineOnTheWeb()
    // The editor opened the note from the service worker's cache, at rev-1.
    rememberLoadedNote({ path: 'notes/a.md', revision: 'rev-1' })
    await persistContent('notes/a.md', '# Changed offline\n')
    await persistContent('notes/a.md', '# Changed again\n')
    expect(offlineEdit('notes/a.md')).toEqual({ path: 'notes/a.md', content: '# Changed again\n', baseRevision: 'rev-1', live: false })
  })

  it('refuses to keep a path outside the vault, offline as online', async () => {
    resetOfflineEditsForTests(memoryOfflineEditStorage())
    goOfflineOnTheWeb()
    await expect(createRemoteNote({ path: '../escape.md', content: '# Out\n' })).rejects.toThrow('not a vault path')
    await expect(persistContent('/abs/note.md', '# Out\n')).rejects.toThrow('not a vault path')
    expect(offlineEdit('../escape.md')).toBeUndefined()
    expect(offlineEdit('/abs/note.md')).toBeUndefined()
  })

  it('keeps a body the editor did not open on this page as a write that never overwrites', async () => {
    resetOfflineEditsForTests(memoryOfflineEditStorage())
    goOfflineOnTheWeb()
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    await persistContent('notes/b.md', '# Typed\n')
    expect(offlineEdit('notes/b.md')?.baseRevision).toBeNull()
  })

  it('still reads notes', async () => {
    goOfflineOnTheWeb()
    await expect(mockInvoke('get_note_content', { path: NOTE })).resolves.toBeTypeOf('string')
  })

  it('refuses a property edit before touching the note', async () => {
    goOfflineOnTheWeb()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const callbacks = frontmatterCallbacks()
    const result = await runFrontmatterAndApply({ op: 'update', path: NOTE, key: 'status', value: 'Done', callbacks })
    expect(result).toBeUndefined()
    expect(callbacks.updateTab).not.toHaveBeenCalled()
    expect(callbacks.cacheContent).not.toHaveBeenCalled()
    expect(callbacks.toast).toHaveBeenCalled()
  })

  it('saves normally on demo data while offline', async () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
    const original = mockNote() ?? ''
    await mockInvoke('save_note_content', { path: NOTE, content: `${original}\nedited` })
    expect(mockNote()).toBe(`${original}\nedited`)
    await mockInvoke('save_note_content', { path: NOTE, content: original })
  })

  it('keeps a new note on the device, leaves it untitled, and refuses a delete, without a request', async () => {
    resetOfflineEditsForTests(memoryOfflineEditStorage())
    goOfflineOnTheWeb()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    await expect(createRemoteNote({ path: 'new.md', content: '# New\n' })).resolves.toBe('new.md')
    expect(offlineEdit('new.md')).toEqual({ path: 'new.md', content: '# New\n', baseRevision: null, live: false })
    await expect(autoRenameRemoteNote('untitled.md', 'Title')).resolves.toBeNull()
    await expect(deleteRemoteNotes(['a.md'])).rejects.toThrow('offline')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('after the session has ended, note bodies and new notes wait on this device, too (TOL-639)', () => {
  beforeEach(() => {
    resetOfflineEditsForTests(memoryOfflineEditStorage())
    openHostedFront()
  })

  afterEach(() => {
    resetAccountForTests()
    leaveHostedFront()
  })

  it('keeps them without a request, and refuses everything else', async () => {
    resetAccountForTests({ status: 'logged_out', account: NORA })
    const fetch = stubFront({})
    rememberLoadedNote({ path: 'notes/a.md', revision: 'rev-1' })
    await persistContent('notes/a.md', '# Typed on\n')
    await expect(createRemoteNote({ path: 'new.md', content: '# New\n' })).resolves.toBe('new.md')
    expect(offlineEdit('notes/a.md')).toEqual({ path: 'notes/a.md', content: '# Typed on\n', baseRevision: 'rev-1', live: false })
    expect(offlineEdit('new.md')).toEqual({ path: 'new.md', content: '# New\n', baseRevision: null, live: false })
    await expect(autoRenameRemoteNote('untitled.md', 'Title')).resolves.toBeNull()
    await expect(deleteRemoteNotes(['a.md'])).rejects.toThrow('logged out')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('keeps a new note whose own request finds the session ended', async () => {
    stubFront({ '/api/account': () => Response.json(NORA) })
    await refreshAccount()
    stubFront({
      '/api/account': () => new Response('', { status: 401 }),
      'https://front.test/v1/files/new.md': () => new Response('', { status: 401 }),
    })
    await expect(createRemoteNote({ path: 'new.md', content: '# New\n' })).resolves.toBe('new.md')
    expect(offlineEdit('new.md')?.content).toBe('# New\n')
    await vi.waitFor(() => expect(isLoggedOut()).toBe(true))
  })
})
