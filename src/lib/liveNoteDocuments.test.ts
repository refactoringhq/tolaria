import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import {
  isWaitingForConnection,
  type LiveNoteDocument,
  liveNoteDocument,
  liveNotePath,
  openLiveNotes,
  reconnectLiveNotes,
  registerLiveNoteDocument,
  subscribeLiveNotes,
  useLiveNoteDocument,
} from './liveNoteDocuments'
import { liveNote } from './liveNoteDocuments.testUtils'

const unregisters: (() => void)[] = []

function register<TDocument extends LiveNoteDocument>(document: TDocument): TDocument {
  unregisters.push(registerLiveNoteDocument(document))
  return document
}

afterEach(() => {
  for (const unregister of unregisters.splice(0)) unregister()
  vi.useRealTimers()
})

describe('live note documents', () => {
  it('finds a registered document by its note path until it is unregistered', () => {
    const document = liveNote('a.md')
    const unregister = registerLiveNoteDocument(document)
    expect(liveNoteDocument('a.md')).toBe(document)
    expect(liveNoteDocument('b.md')).toBeNull()
    unregister()
    expect(liveNoteDocument('a.md')).toBeNull()
  })

  it('follows a document whose note was renamed', () => {
    const document = register(liveNote('untitled.md'))
    document.path = 'renamed.md'
    expect(liveNoteDocument('untitled.md')).toBeNull()
    expect(liveNoteDocument('renamed.md')).toBe(document)
    expect(liveNotePath(document.doc)).toBe('renamed.md')
  })

  it('keeps a document registered while the hook holds it', () => {
    const first = liveNote('first.md')
    const second = liveNote('second.md')
    const { rerender, unmount } = renderHook(({ document }) => useLiveNoteDocument(document), {
      initialProps: { document: first as LiveNoteDocument | null },
    })
    expect(liveNoteDocument('first.md')).toBe(first)

    rerender({ document: second })
    expect(liveNoteDocument('first.md')).toBeNull()
    expect(liveNoteDocument('second.md')).toBe(second)

    rerender({ document: null })
    expect(liveNoteDocument('second.md')).toBeNull()

    rerender({ document: first })
    unmount()
    expect(liveNoteDocument('first.md')).toBeNull()
  })
})

describe('the connection of live note documents (TOL-639)', () => {
  it.each(['connecting', 'syncing', 'offline', 'closed'] as const)('keeps what is typed on the page while %s', (status) => {
    const { doc } = register(liveNote('a.md', status))
    expect(isWaitingForConnection(doc)).toBe(true)
    expect(openLiveNotes.isLive('a.md')).toBe(true)
    expect(openLiveNotes.isInStep('a.md')).toBe(false)
  })

  it('has nothing waiting once in step, nor for a document that is not open', () => {
    const { doc } = register(liveNote('a.md'))
    expect(isWaitingForConnection(doc)).toBe(false)
    expect(openLiveNotes.isInStep('a.md')).toBe(true)
    expect(isWaitingForConnection(new Y.Doc())).toBe(false)
    expect(openLiveNotes.isInStep('b.md')).toBe(false)
  })

  it('tells when a document has caught up, and when it is left', () => {
    const document = liveNote('a.md', 'offline')
    const unregister = registerLiveNoteDocument(document)
    const chance = vi.fn()
    const stop = subscribeLiveNotes(chance)

    document.provider.become('syncing')
    expect(chance).not.toHaveBeenCalled()
    document.provider.become('synced')
    expect(chance).toHaveBeenCalledTimes(1)
    unregister()
    expect(chance).toHaveBeenCalledTimes(2)

    document.provider.become('synced')
    stop()
    register(liveNote('b.md'))
    expect(chance).toHaveBeenCalledTimes(2)
  })

  it('connects every open document again and waits until all have caught up', async () => {
    const first = register(liveNote('a.md', 'offline'))
    const second = register(liveNote('b.md', 'offline'))
    const done = vi.fn()
    const connected = reconnectLiveNotes(60_000).then(done)

    expect(first.provider.reconnect).toHaveBeenCalledTimes(1)
    expect(second.provider.reconnect).toHaveBeenCalledTimes(1)
    first.provider.become('synced')
    await Promise.resolve()
    expect(done).not.toHaveBeenCalled()
    second.provider.become('synced')
    await connected
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('does not wait longer than it is given for a document that stays away', async () => {
    vi.useFakeTimers()
    register(liveNote('a.md', 'offline'))
    const done = vi.fn()
    void reconnectLiveNotes(10_000).then(done)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toHaveBeenCalledTimes(1)
  })
})
