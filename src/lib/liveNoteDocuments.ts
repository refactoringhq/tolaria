import { useEffect } from 'react'
import type * as Y from 'yjs'
import type { CollabProvider } from '../../packages/collab-client/src/collabProvider'
import { watchLiveEdits } from './liveNoteEdits'

/**
 * The live documents open on this page (the web build with a Tolaria remote), so writes that
 * do not come from the editor, like property edits, go into the document instead of the file,
 * and the offline outbox knows which edits a document still has to send itself.
 */
export interface LiveNoteDocument {
  /** The note the document belongs to now: it follows a rename made from this page. */
  readonly path: string
  readonly doc: Y.Doc
  /** Its connection to the server. */
  readonly provider: Pick<CollabProvider, 'status' | 'onStatus' | 'whenSynced' | 'reconnect'>
}

type Listener = () => void

const documents = new Set<LiveNoteDocument>()
const listeners = new Set<Listener>()

function notify(): void {
  for (const listener of listeners) listener()
}

/** Returns the unregister. */
export function registerLiveNoteDocument(document: LiveNoteDocument): () => void {
  documents.add(document)
  const stopWatching = watchLiveEdits(document)
  const stop = document.provider.onStatus((status) => {
    if (status === 'synced') notify()
  })
  return () => {
    stop()
    stopWatching()
    documents.delete(document)
    notify()
  }
}

export function liveNoteDocument(path: string): LiveNoteDocument | null {
  for (const document of documents) {
    if (document.path === path) return document
  }
  return null
}

function registered(doc: Y.Doc): LiveNoteDocument | undefined {
  return [...documents].find((document) => document.doc === doc)
}

/** The note `doc` belongs to now: a rename reaches it before the editor. */
export function liveNotePath(doc: Y.Doc): string | undefined {
  return registered(doc)?.path
}

/** What is typed into `doc` stays on this page until its connection is back. */
export function isWaitingForConnection(doc: Y.Doc): boolean {
  const document = registered(doc)
  return document !== undefined && document.provider.status !== 'synced'
}

/** What the offline outbox asks about open notes before it sends their edits. */
export const openLiveNotes = {
  isLive: (path: string): boolean => liveNoteDocument(path) !== null,
  /** The server has everything typed into the note's document. */
  isInStep: (path: string): boolean => liveNoteDocument(path)?.provider.status === 'synced',
}

/** Told whenever an open document has caught up with the server, or is left. Returns the stop. */
export function subscribeLiveNotes(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Connects every open document again at once. Resolves when all have caught up, at the latest after `withinMs`. */
export async function reconnectLiveNotes(withinMs: number): Promise<void> {
  const caughtUp = [...documents].map(({ provider }) => {
    provider.reconnect()
    return provider.whenSynced()
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLong = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, withinMs)
  })
  await Promise.race([Promise.all(caughtUp), tooLong])
  clearTimeout(timer)
}

/** Keeps `document` registered while it is set. */
export function useLiveNoteDocument(document: LiveNoteDocument | null): void {
  useEffect(() => (document ? registerLiveNoteDocument(document) : undefined), [document])
}
