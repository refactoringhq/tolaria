import { keepsNothing } from '../account/pagePerson'
import { forgetNoteRevisions } from './noteRevisions'
import { indexedDbOfflineEditStorage, type OfflineEditChange, type OfflineEditStorage } from './offlineEditStorage'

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
  /**
   * Set once the server refused it for good (no access, too large): the edit is then kept
   * only for the user to copy, under this id, so a later refusal of the note keeps its own.
   */
  rejectedId?: string
}

export type OfflineEditInput = Omit<OfflineEdit, 'live'> & { live?: boolean }

type Listener = () => void

let storage: OfflineEditStorage = indexedDbOfflineEditStorage()
// False once storage failed: from then on this page's memory is its only outbox.
let storageWorks = true
let edits = new Map<string, OfflineEdit>()
let rejected = new Map<string, OfflineEdit>()
let rejections = 0
let loading: Promise<void> | null = null
// Bumped when the account leaves: a read started before then must not bring its edits back.
let generation = 0
let version = 0
const listeners = new Set<Listener>()

function changed(): void {
  version += 1
  for (const listener of listeners) listener()
}

/** Where an edit is stored: under its note while queued, under its own id once refused. */
export function offlineEditKey(edit: Pick<OfflineEdit, 'path' | 'rejectedId'>): string {
  return edit.rejectedId === undefined ? edit.path : `rejected:${edit.rejectedId}`
}

function sharesStorage(): boolean {
  return storage.durable && storageWorks
}

/**
 * Changes one stored record on what storage holds right now, which another tab of the vault
 * may have changed since this page read it. Without working storage, on this page's copy.
 */
async function applyChange(key: string, change: OfflineEditChange, onPage: OfflineEdit | undefined): Promise<OfflineEdit | undefined> {
  if (sharesStorage()) {
    try {
      return await storage.update(key, change)
    } catch (error) {
      console.warn('[offline] Offline edits could not be stored:', error)
      storageWorks = false
    }
  }
  const next = change(onPage)
  return next === undefined ? onPage : (next ?? undefined)
}

function setQueued(path: string, edit: OfflineEdit | undefined): void {
  if (edit) edits.set(path, edit)
  else edits.delete(path)
  changed()
}

function adoptStored(stored: OfflineEdit[], readAt: number): void {
  if (readAt !== generation) return
  const queued = stored.filter((edit) => edit.rejectedId === undefined)
  const refused = stored.filter((edit) => edit.rejectedId !== undefined)
  // Edits made on this page before the read finished are newer than the stored ones.
  edits = new Map([...queued.map((edit): [string, OfflineEdit] => [edit.path, edit]), ...edits])
  rejected = new Map([...refused.map((edit): [string, OfflineEdit] => [edit.rejectedId ?? edit.path, edit]), ...rejected])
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

/**
 * Reads the outbox again, as every tab of the vault left it: before sending, so an edit
 * another tab kept is sent too and one it already sent is not sent twice.
 */
export async function refreshOfflineEdits(): Promise<void> {
  await loadOfflineEdits()
  if (!sharesStorage()) return
  const readAt = generation
  const stored = await storage.load().catch(() => null)
  if (stored === null || readAt !== generation) return
  edits = new Map()
  rejected = new Map()
  adoptStored(stored, readAt)
}

export function offlineEdit(path: string): OfflineEdit | undefined {
  return edits.get(path)
}

export function offlineEdits(): OfflineEdit[] {
  return [...edits.values()]
}

/**
 * The note's latest content. The base of its first offline edit stays, since that is the
 * version the user started from; an edit outside a live document makes the entry local.
 */
function keptEdit(stored: OfflineEdit | undefined, input: OfflineEditInput): OfflineEdit {
  return {
    path: input.path,
    content: input.content,
    baseRevision: stored ? stored.baseRevision : input.baseRevision,
    live: (stored?.live ?? true) && input.live === true,
  }
}

/**
 * Logging out deletes the outbox, and so does a vault that is gone (TOL-676): what was typed just
 * before doesn't come back into it. The storage asks while it changes the record, because the
 * edit may have been on its way there when that happened.
 */
export async function keepOfflineEdit(input: OfflineEditInput): Promise<void> {
  await loadOfflineEdits()
  const change: OfflineEditChange = (stored) => (keepsNothing() ? undefined : keptEdit(stored, input))
  setQueued(input.path, await applyChange(input.path, change, edits.get(input.path)))
}

/**
 * The server has `sent`: its entry goes, unless the note was typed again meanwhile (in any
 * tab). Then the newer content stays queued, based on `revision`, the version the server stored.
 */
function settledEdit(stored: OfflineEdit | undefined, sent: Pick<OfflineEdit, 'path' | 'content'>, revision: string | null): OfflineEdit | null | undefined {
  if (!stored) return undefined
  if (stored.content === sent.content) return null
  return revision === null ? undefined : { ...stored, baseRevision: revision }
}

export function settleOfflineEdit(sent: Pick<OfflineEdit, 'path' | 'content'>, revision: string | null): Promise<void> {
  const onPage = edits.get(sent.path)
  return applyChange(sent.path, (stored) => settledEdit(stored, sent, revision), onPage).then((left) => {
    if (left !== onPage) setQueued(sent.path, left)
  })
}

/** Nothing waits for the note anymore: it was deleted, or went on under another path. */
export async function dropOfflineEdit(path: string): Promise<void> {
  if (!edits.has(path)) return
  await applyChange(path, () => null, edits.get(path))
  setQueued(path, undefined)
}

/** The note moved, and what still waits for it goes along. */
export async function moveOfflineEdit({ from, to }: { from: string; to: string }): Promise<void> {
  const edit = edits.get(from)
  if (!edit) return
  await keepOfflineEdit({ ...edit, path: to })
  await dropOfflineEdit(from)
}

/**
 * The server refused the edit for good: it leaves the queue, so the note syncs again, and is
 * kept apart, with whatever was typed since, until the user has copied it and dismissed it.
 */
export async function rejectOfflineEdit(path: string): Promise<void> {
  let taken: OfflineEdit | undefined
  await applyChange(path, (stored) => {
    taken = stored
    return stored ? null : undefined
  }, edits.get(path))
  if (!taken) return
  setQueued(path, undefined)
  rejections += 1
  const refused = { ...taken, rejectedId: `${path}#${Date.now()}-${rejections}` }
  await applyChange(offlineEditKey(refused), () => refused, undefined)
  rejected.set(refused.rejectedId, refused)
  changed()
}

/** Edits the server refused, oldest first. */
export function rejectedOfflineEdits(): OfflineEdit[] {
  return [...rejected.values()]
}

export async function dismissRejectedOfflineEdit(rejectedId: string): Promise<void> {
  const refused = rejected.get(rejectedId)
  if (!refused) return
  await applyChange(offlineEditKey(refused), () => null, refused)
  rejected.delete(rejectedId)
  changed()
}

/**
 * How many changes would be lost if the account left this browser now: everything
 * `clearOfflineEdits` deletes, in every vault, refused changes included.
 */
export async function countOfflineEdits(): Promise<number> {
  const onPage = edits.size + rejected.size
  if (!sharesStorage()) return onPage
  return storage.count().catch(() => onPage)
}

/**
 * Deletes every kept edit, of every vault: the account left this browser, and like every
 * other offline copy (ADR 0282) nothing of it may stay behind, unsent edits included.
 */
export async function clearOfflineEdits(): Promise<void> {
  generation += 1
  edits = new Map()
  rejected = new Map()
  forgetNoteRevisions()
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
  storageWorks = true
  edits = new Map()
  rejected = new Map()
  loading = null
  generation += 1
  changed()
}
