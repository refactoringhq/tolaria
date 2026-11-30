/**
 * The server revision each note was last read at or written as on this page (TOL-422). A note
 * edited outside its live document is saved through the outbox on that revision, so a version
 * someone else saved since becomes a conflict copy instead of being overwritten.
 */

const revisions = new Map<string, string>()

export function rememberNoteRevision(path: string, revision: string): void {
  if (revision) revisions.set(path, revision)
}

export function rememberedNoteRevision(path: string): string | undefined {
  return revisions.get(path)
}

export function forgetNoteRevisions(): void {
  revisions.clear()
}
