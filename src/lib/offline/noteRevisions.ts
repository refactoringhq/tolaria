/**
 * What this page knows about each note's server version (TOL-422): the revision the editor
 * loaded it at (or this page last wrote), and, after a save of it became a conflict copy,
 * that copy. A save outside a live document names the revision, so a version someone else
 * saved since becomes a conflict copy instead of being overwritten; once it has, the next
 * saves of the same edits go on into that copy instead of making a new copy each time.
 */

const revisions = new Map<string, string>()
const copies = new Map<string, string>()

export function rememberNoteRevision(path: string, revision: string): void {
  if (revision) revisions.set(path, revision)
}

export function rememberedNoteRevision(path: string): string | undefined {
  return revisions.get(path)
}

/** The editor (re)loaded the note at `revision`: it shows that version from now on. */
export function rememberLoadedNote(path: string, revision: string): void {
  copies.delete(path)
  rememberNoteRevision(path, revision)
}

/** The note's edits were saved as `copyPath`; the editor still shows them. */
export function keepEditsInCopy(path: string, copyPath: string): void {
  copies.set(path, copyPath)
}

export function conflictCopyOf(path: string): string | undefined {
  return copies.get(path)
}

export function forgetNoteRevisions(): void {
  revisions.clear()
  copies.clear()
}
