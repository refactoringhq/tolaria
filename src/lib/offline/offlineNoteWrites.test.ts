import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { persistContent } from '../../hooks/useSaveNote'
import { createVaultBackend } from '../vaultBackend'
import { forgetNoteRevisions } from './noteRevisions'
import { replayOfflineEdits } from './offlineEditReplay'
import { offlineEdit, resetOfflineEditsForTests } from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'

const mockInvoke = vi.hoisted(() => vi.fn(async () => null))

vi.mock('../../mock-tauri', () => ({
  isTauri: () => false,
  mockInvoke,
  updateMockContent: vi.fn(),
}))

interface Call {
  method: string
  path: string
  headers: Record<string, string>
}

let calls: Call[]
let serverRevision: string

function configureRemote(on: boolean) {
  const target = window as { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }
  if (on) {
    target.TOLARIA_REMOTE_URL = 'https://vault.example'
    target.TOLARIA_REMOTE_TOKEN = 'token-for-tests'
  } else {
    delete target.TOLARIA_REMOTE_URL
    delete target.TOLARIA_REMOTE_TOKEN
  }
}

function sendOutbox() {
  return replayOfflineEdits({
    files: { write: (path, content, options) => createVaultBackend().files.write(path, content, options) },
    isLive: () => false,
  })
}

beforeEach(() => {
  calls = []
  serverRevision = 'rev-1'
  configureRemote(true)
  forgetNoteRevisions()
  resetOfflineEditsForTests(memoryOfflineEditStorage())
  mockInvoke.mockClear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      calls.push({ method, path: new URL(url).pathname, headers: init.headers as Record<string, string> })
      if (method === 'PUT') serverRevision = `rev-${calls.length}`
      return new Response(method === 'PUT' ? '{}' : '# Server note\n', { headers: { etag: `"${serverRevision}"` } })
    }),
  )
})

afterEach(() => {
  configureRemote(false)
  vi.unstubAllGlobals()
})

describe('saving a note outside its live document on a Tolaria remote, online (TOL-422)', () => {
  it('reaches the server on the revision the note was read at, never the browser mock', async () => {
    await createVaultBackend().files.read('sheet.md')
    serverRevision = 'rev-someone-else'

    await persistContent('sheet.md', 'typed online')

    expect(mockInvoke).not.toHaveBeenCalled()
    expect(offlineEdit('sheet.md')).toMatchObject({ content: 'typed online', baseRevision: 'rev-1' })
    await sendOutbox()
    const put = calls.find(({ method }) => method === 'PUT')
    expect(put).toMatchObject({ path: '/v1/files/sheet.md', headers: expect.objectContaining({ 'if-match': '"rev-1"' }) })
  })

  it('keeps a save typed right after the outbox was sent, on the revision it wrote', async () => {
    await createVaultBackend().files.read('idea.md')
    await persistContent('idea.md', 'offline edit')
    await sendOutbox()
    expect(offlineEdit('idea.md')).toBeUndefined()
    const written = serverRevision

    await persistContent('idea.md', 'typed before the live document opened')

    expect(mockInvoke).not.toHaveBeenCalled()
    expect(offlineEdit('idea.md')).toMatchObject({ content: 'typed before the live document opened', baseRevision: written })
  })

  it('still saves through the browser mock without a remote', async () => {
    configureRemote(false)
    await persistContent('/vault/note.md', 'local')
    expect(mockInvoke).toHaveBeenCalledWith('save_note_content', { path: '/vault/note.md', content: 'local' })
    expect(offlineEdit('/vault/note.md')).toBeUndefined()
  })
})
