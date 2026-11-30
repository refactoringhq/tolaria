import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearNoteContentCache, loadContentForOpen, prefetchNoteContent } from '../../hooks/noteContentCache'
import { persistContent } from '../../hooks/useSaveNote'
import type { VaultEntry } from '../../types'
import { createVaultBackend } from '../vaultBackend'
import { conflictCopyOf, forgetNoteRevisions, rememberLoadedNote } from './noteRevisions'
import { offlineConflictCopy, offlineConflictCopyKind } from './offlineEditReplay'
import { keepOfflineEdit, offlineEdit, resetOfflineEditsForTests } from './offlineEdits'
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
  body?: string
}

type Answer = (call: Call) => Response | Promise<Response>

let calls: Call[]
let answer: Answer

function written(revision: string): Response {
  return new Response('{}', { headers: { etag: `"${revision}"` } })
}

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

const sent = () => calls.map(({ method, path }) => `${method} ${path}`)

beforeEach(() => {
  calls = []
  answer = () => written('rev-2')
  configureRemote(true)
  forgetNoteRevisions()
  resetOfflineEditsForTests(memoryOfflineEditStorage())
  mockInvoke.mockClear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const call = {
        method: init.method ?? 'GET',
        path: new URL(url).pathname,
        headers: init.headers as Record<string, string>,
        body: typeof init.body === 'string' ? init.body : undefined,
      }
      calls.push(call)
      return answer(call)
    }),
  )
})

afterEach(() => {
  configureRemote(false)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('saving a note outside its live document on a Tolaria remote, online (TOL-422)', () => {
  it('writes it to the server at once, on the revision the editor loaded, never the browser mock', async () => {
    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-1' })

    await persistContent('sheet.md', 'typed online')

    expect(mockInvoke).not.toHaveBeenCalled()
    expect(calls).toEqual([
      expect.objectContaining({ method: 'PUT', path: '/v1/files/sheet.md', body: 'typed online', headers: expect.objectContaining({ 'if-match': '"rev-1"' }) }),
    ])
    expect(offlineEdit('sheet.md')).toBeUndefined()
  })

  it('names the revision the note was opened at, not one a later read saw', async () => {
    clearNoteContentCache()
    answer = ({ method }) => (method === 'GET' ? new Response('# Sheet', { headers: { etag: '"rev-open"' } }) : written('rev-2'))
    await loadContentForOpen({ entry: { path: 'sheet.md' } as VaultEntry, forceReload: true, cachedEntry: null })
    answer = ({ method }) => (method === 'GET' ? new Response('# Sheet, changed', { headers: { etag: '"rev-later"' } }) : written('rev-2'))
    await createVaultBackend().files.read('sheet.md')
    clearNoteContentCache()
    prefetchNoteContent({ path: 'sheet.md' } as VaultEntry)
    await vi.waitFor(() => expect(calls.filter(({ method }) => method === 'GET')).toHaveLength(3))

    await persistContent('sheet.md', 'typed')

    expect(calls.at(-1)?.headers).toMatchObject({ 'if-match': '"rev-open"' })
  })

  it('names the revision it wrote on the next save', async () => {
    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-1' })
    await persistContent('sheet.md', 'one')
    await persistContent('sheet.md', 'two')
    expect(calls[1].headers).toMatchObject({ 'if-match': '"rev-2"' })
  })

  it('keeps a version saved elsewhere meanwhile, and sends these edits and the next ones to one copy', async () => {
    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-1' })
    const copy = 'sheet (conflict 2026-11-30 0400).md'
    answer = ({ method, path }) => {
      const onCopy = decodeURIComponent(path).endsWith(copy)
      if (method === 'PUT' && !onCopy) return new Response(JSON.stringify({ outcome: 'conflict', path: copy }), { status: 409 })
      if (method === 'GET' && onCopy) return new Response('mine', { headers: { etag: '"rev-copy"' } })
      return written('rev-9')
    }

    await persistContent('sheet.md', 'mine')
    await persistContent('sheet.md', 'mine, typed on')
    await persistContent('sheet.md', 'mine, typed on and on')

    expect(offlineConflictCopy()).toBe(copy)
    expect(offlineConflictCopyKind()).toBe('stale')
    const puts = calls.filter(({ method }) => method === 'PUT')
    expect(puts.map(({ path }) => decodeURIComponent(path))).toEqual(['/v1/files/sheet.md', `/v1/files/${copy}`, `/v1/files/${copy}`])
    expect(puts[1]).toMatchObject({ body: 'mine, typed on', headers: expect.objectContaining({ 'if-match': '"rev-copy"' }) })
    expect(puts[2].headers).toMatchObject({ 'if-match': '"rev-9"' })

    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-9' })
    expect(conflictCopyOf('sheet.md')).toBeUndefined()
  })

  it('never overwrites a change made to its conflict copy elsewhere: that becomes a copy too', async () => {
    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-1' })
    const copy = 'sheet (conflict 1).md'
    const copyOfCopy = 'sheet (conflict 1) (conflict 2).md'
    answer = ({ method, path }) => {
      const target = decodeURIComponent(path)
      if (method === 'GET') return new Response('x', { headers: { etag: '"rev-copy"' } })
      if (target.endsWith('sheet.md')) return new Response(JSON.stringify({ outcome: 'conflict', path: copy }), { status: 409 })
      if (target.endsWith(copy)) return new Response(JSON.stringify({ outcome: 'conflict', path: copyOfCopy }), { status: 409 })
      return written('rev-3')
    }

    await persistContent('sheet.md', 'mine')
    await persistContent('sheet.md', 'mine, typed on')
    await persistContent('sheet.md', 'mine, typed on and on')

    expect(conflictCopyOf('sheet.md')).toBe(copyOfCopy)
    expect(calls.filter(({ method }) => method === 'PUT').map(({ path }) => decodeURIComponent(path)).at(-1)).toBe(`/v1/files/${copyOfCopy}`)
  })

  it('names no revision when the editor never opened the note on this page, so it cannot overwrite', async () => {
    await persistContent('sheet.md', 'typed')

    expect(calls).toEqual([
      expect.objectContaining({ method: 'PUT', path: '/v1/files/sheet.md', headers: expect.objectContaining({ 'if-none-match': '*' }) }),
    ])
  })

  it('fails the save when the server kept no copy of a conflicting write', async () => {
    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-1' })
    answer = ({ method }) => (method === 'PUT' ? new Response('{}', { status: 409 }) : new Response('', { status: 404 }))

    await expect(persistContent('sheet.md', 'mine')).rejects.toThrow('could not be saved')
    expect(offlineEdit('sheet.md')).toBeUndefined()
  })

  it('fails the save the server refuses for good, so the note stays unsaved', async () => {
    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-1' })
    answer = () => new Response('{}', { status: 403 })

    await expect(persistContent('sheet.md', 'mine')).rejects.toThrow('403')
    expect(offlineEdit('sheet.md')).toBeUndefined()
  })

  it('keeps the save on this device when the server cannot be reached', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-1' })
    answer = () => {
      throw new TypeError('Failed to fetch')
    }

    await persistContent('sheet.md', 'typed while the server was away')

    expect(offlineEdit('sheet.md')).toMatchObject({ content: 'typed while the server was away', baseRevision: 'rev-1' })
  })

  it('lands overlapping saves of a note in the order they were made', async () => {
    rememberLoadedNote({ path: 'sheet.md', revision: 'rev-1' })
    let release: () => void = () => {}
    const firstHeld = new Promise<void>((resolve) => {
      release = resolve
    })
    answer = async () => {
      if (calls.length === 1) await firstHeld
      return written(`rev-${calls.length + 1}`)
    }

    const first = persistContent('sheet.md', 'older')
    const second = persistContent('sheet.md', 'newer')
    release()
    await Promise.all([first, second])

    expect(calls.map(({ body }) => body)).toEqual(['older', 'newer'])
  })

  it('still saves through the browser mock without a remote', async () => {
    configureRemote(false)
    await persistContent('/vault/note.md', 'local')
    expect(mockInvoke).toHaveBeenCalledWith('save_note_content', { path: '/vault/note.md', content: 'local' })
    expect(offlineEdit('/vault/note.md')).toBeUndefined()
  })
})

describe('a note whose edit still waits to be sent (TOL-422)', () => {
  it('keeps its next saves in line behind it', async () => {
    await keepOfflineEdit({ path: 'sheet.md', content: 'waiting', baseRevision: 'rev-1' })
    await persistContent('sheet.md', 'typed after')
    expect(calls).toEqual([])
    expect(offlineEdit('sheet.md')).toMatchObject({ content: 'typed after', baseRevision: 'rev-1' })
  })

  it('is sent before it is read, so the read is the server\'s version', async () => {
    await keepOfflineEdit({ path: 'sheet.md', content: 'waiting', baseRevision: 'rev-1' })
    answer = ({ method }) => (method === 'PUT' ? written('rev-2') : new Response('waiting', { headers: { etag: '"rev-2"' } }))

    const file = await createVaultBackend().files.read('sheet.md')

    expect(sent()).toEqual(['PUT /v1/files/sheet.md', 'GET /v1/files/sheet.md'])
    expect(file).toEqual({ path: 'sheet.md', content: 'waiting', revision: 'rev-2' })
  })

  it('is sent before it is deleted, so the delete does not bring it back', async () => {
    await keepOfflineEdit({ path: 'sheet.md', content: 'waiting', baseRevision: 'rev-1' })
    answer = ({ method }) => (method === 'GET' ? new Response('waiting', { headers: { etag: '"rev-2"' } }) : written('rev-2'))

    await createVaultBackend().files.delete(['sheet.md'])

    expect(sent()).toEqual(['PUT /v1/files/sheet.md', 'GET /v1/files/sheet.md', 'DELETE /v1/files/sheet.md'])
    expect(offlineEdit('sheet.md')).toBeUndefined()
  })

  it('is sent before its folder is deleted', async () => {
    await keepOfflineEdit({ path: 'plans/sheet.md', content: 'waiting', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'plansx/other.md', content: 'not inside', baseRevision: 'rev-1' })
    answer = ({ method }) => (method === 'PUT' ? written('rev-2') : new Response('{"path":"plans"}'))

    await createVaultBackend().files.deleteFolder('plans').catch(() => undefined)

    expect(sent()[0]).toBe('PUT /v1/files/plans/sheet.md')
    expect(sent()).not.toContain('PUT /v1/files/plansx/other.md')
  })
})

describe('a renamed note (TOL-422)', () => {
  it('keeps the revision the editor loaded, so its next save still names it', async () => {
    rememberLoadedNote({ path: 'untitled.md', revision: 'rev-1' })
    answer = ({ method }) => (method === 'POST' ? new Response(JSON.stringify({ from: 'untitled.md', path: 'plan.md' })) : written('rev-2'))

    await createVaultBackend().files.rename({ path: 'untitled.md', newTitle: 'Plan' })
    await persistContent('plan.md', 'typed after the rename')

    expect(calls.at(-1)).toMatchObject({ method: 'PUT', path: '/v1/files/plan.md', headers: expect.objectContaining({ 'if-match': '"rev-1"' }) })
  })
})
