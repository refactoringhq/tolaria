import type { VaultFile } from '../vaultBackend/types'

/**
 * What this page knows about each note's server version (TOL-422): the revision the editor
 * loaded it at (or this page last wrote), and, after a save of it became a conflict copy,
 * that copy. A save outside a live document names the revision, so a version someone else
 * saved since becomes a conflict copy instead of being overwritten; once it has, the next
 * saves of the same edits go on into that copy instead of making a new copy each time.
 */

/** A note at a server revision. */
export interface NoteVersion {
  path: string
  revision: string
}

/** A note whose edits were saved as a conflict copy. */
export interface NoteCopy {
  path: string
  copyPath: string
}

const revisions = new Map<string, string>()
const copies = new Map<string, string>()
const fetched = new Map<string, { revision: string; digest: number }>()

/** A 32-bit FNV-1a digest: enough to tell the content a read brought from any other. */
function digestOf(content: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < content.length; index++) {
    hash ^= content.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

export function rememberNoteRevision({ path, revision }: NoteVersion): void {
  if (revision) revisions.set(path, revision)
}

export function rememberedNoteRevision(path: string): string | undefined {
  return revisions.get(path)
}

/** The editor (re)loaded the note at `revision`: it shows that version from now on. */
export function rememberLoadedNote(version: NoteVersion): void {
  copies.delete(version.path)
  rememberNoteRevision(version)
}

/**
 * A read brought this version of the note. It may only be a prefetch: the editor shows that
 * version once `noteOpened` gets the same content.
 */
export function noteFetched({ path, revision, content }: VaultFile): void {
  fetched.set(path, { revision, digest: digestOf(content) })
}

/** The editor opened the note with `content`: the version it was fetched at is now its base. */
export function noteOpened({ path, content }: Pick<VaultFile, 'path' | 'content'>): void {
  const read = fetched.get(path)
  if (read && read.digest === digestOf(content)) rememberLoadedNote({ path, revision: read.revision })
}

/** The note moved: what is known about it moves with it. */
export function moveNoteRevision(move: { from: string; to: string }): void {
  const revision = revisions.get(move.from)
  const copy = copies.get(move.from)
  if (revision) revisions.set(move.to, revision)
  if (copy) copies.set(move.to, copy)
}

/**
 * The note's edits were saved as `copyPath`; the editor still shows them. The copy is read
 * at once for its revision, so the next saves into it name it and never overwrite a change
 * made to the copy elsewhere; a copy that cannot be read is written only where nothing is.
 */
export async function keepEditsInCopy({ path, copyPath }: NoteCopy, read?: (path: string) => Promise<VaultFile>): Promise<void> {
  copies.set(path, copyPath)
  const file = await read?.(copyPath).catch(() => null)
  if (file) rememberNoteRevision({ path: copyPath, revision: file.revision })
}

export function conflictCopyOf(path: string): string | undefined {
  return copies.get(path)
}

export function forgetNoteRevisions(): void {
  revisions.clear()
  copies.clear()
  fetched.clear()
}
