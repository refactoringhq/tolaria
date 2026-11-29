import { indexedDbOfflineEditStorage, type OfflineEditStorage } from './offlineEditStorage'

/**
 * The web's offline outbox (TOL-422): note edits and new notes made while the network is gone,
 * kept on this device until the server has them. Each note has at most one entry, holding its
 * latest content and the revision the first offline edit was based on, so the replay can tell
 * the server which version it edited and the server keeps a conflict copy instead of
 * overwriting a newer one.
 */

export interface OfflineEdit {
  /** Vault-relative path of the note. */
  path: string
  /** The note's whole markdown, as last typed. */
  content: string
  /** The revision the edit started from; `null` for a note created offline. */
  baseRevision: string | null
  /**
   * Typed into a live document that was still open: the document sends it itself when the
   * connection is back, so this copy only matters once that document is gone (a reload).
   */
  live: boolean
}

export type OfflineEditInput = Omit<OfflineEdit, 'live'> & { live?: boolean }

type Listener = () => void

let storage: OfflineEditStorage = indexedDbOfflineEditStorage()
let edits = new Map<string, OfflineEdit>()
let loading: Promise<void> | null = null
// Bumped when the account leaves: a read started before then must not bring its edits back.
let generation = 0
let version = 0
const listeners = new Set<Listener>()

function changed(): void {
  version += 1
  for (const listener of listeners) listener()
}

function persist(): Promise<void> {
  return storage.save([...edits.values()]).catch((error: unknown) => {
    console.warn('[offline] Offline edits could not be stored:', error)
  })
}

function adoptStored(stored: OfflineEdit[], readAt: number): void {
  if (readAt !== generation) return
  // Edits made on this page before the read finished are newer than the stored ones.
  edits = new Map([...stored.map((edit): [string, OfflineEdit] => [edit.path, edit]), ...edits])
  changed()
}

/** Reads the outbox stored by an earlier page once; every later call shares that read. */
export function loadOfflineEdits(): Promise<void> {
  const readAt = generation
  loading ??= storage
    .load()
    .then((stored) => adoptStored(stored, readAt))
    .catch((error: unknown) => {
      console.warn('[offline] Offline edits could not be read:', error)
    })
  return loading
}

export function offlineEdit(path: string): OfflineEdit | undefined {
  return edits.get(path)
}

export function offlineEdits(): OfflineEdit[] {
  return [...edits.values()]
}

/**
 * Keeps the note's latest content. The base of its first offline edit stays, since that is
 * the version the user started from; an edit outside a live document makes the entry local.
 */
export async function keepOfflineEdit(input: OfflineEditInput): Promise<void> {
  await loadOfflineEdits()
  const earlier = edits.get(input.path)
  edits.set(input.path, {
    path: input.path,
    content: input.content,
    baseRevision: earlier ? earlier.baseRevision : input.baseRevision,
    live: (earlier?.live ?? true) && input.live === true,
  })
  changed()
  await persist()
}

/**
 * The server has `sent`: its entry goes, unless the note was typed again meanwhile. Then the
 * newer content stays queued, based on `revision`, the version the server stored.
 */
export async function settleOfflineEdit(sent: Pick<OfflineEdit, 'path' | 'content'>, revision: string | null): Promise<void> {
  const current = edits.get(sent.path)
  if (!current) return
  if (current.content === sent.content) edits.delete(sent.path)
  else if (revision !== null) edits.set(sent.path, { ...current, baseRevision: revision })
  else return
  changed()
  await persist()
}

/**
 * Deletes every kept edit, of every vault: the account left this browser, and like every
 * other offline copy (ADR 0282) nothing of it may stay behind, unsent edits included.
 */
export async function clearOfflineEdits(): Promise<void> {
  generation += 1
  edits = new Map()
  // Nothing stored is left to read: the cleared outbox is the loaded one.
  loading = Promise.resolve()
  changed()
  await storage.clear()
}

export function subscribeOfflineEdits(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Changes whenever the outbox does, for `useSyncExternalStore`. */
export function offlineEditsVersion(): number {
  return version
}

/** Tests: a fresh outbox over the given storage. */
export function resetOfflineEditsForTests(next: OfflineEditStorage): void {
  storage = next
  edits = new Map()
  loading = null
  generation += 1
  changed()
}
