/**
 * Resolves Markdown link destinations to the outgoing-link targets the Rust
 * save/scan parser stores: the vault-relative path of an existing `.md` note,
 * without its extension. Unknown or out-of-vault files never count.
 */
import type { VaultEntry } from '../types'
import type { MarkdownLinkDestination } from './markdownLinkDestinations'
import type { MarkdownLinkPath } from './markdownLinkPath'

export interface MarkdownLinkVault {
  defaultRoot: string
  entries: readonly VaultEntry[]
}

interface MarkdownLinkSource {
  directory: string
  root: string
}

interface NotePathIndex {
  byPath: Map<string, VaultEntry>
  rawPaths: string[]
}

let cachedIndex: NotePathIndex | null = null
let publishedVault: MarkdownLinkVault | null = null

const WINDOWS_PATH = /^(?:[A-Za-z]:[\\/]|\\\\)/

/** Collapses `.`/`..`; backslashes separate folders only in Windows paths, as on that OS. */
function normalizeAbsolutePath(path: string): string {
  const segments: string[] = []
  const slashed = WINDOWS_PATH.test(path) ? path.replaceAll('\\', '/') : path
  for (const segment of slashed.split('/')) {
    if (segment === '..') segments.pop()
    else if (segment !== '' && segment !== '.') segments.push(segment)
  }
  const joined = segments.join('/')
  return path.startsWith('/') ? `/${joined}` : joined
}

function hasSamePaths(index: NotePathIndex, entries: readonly VaultEntry[]): boolean {
  return index.rawPaths.length === entries.length && entries.every((entry, position) => entry.path === index.rawPaths.at(position))
}

/** Live edits replace the entries array on every sync; the index is only rebuilt when a path changes. */
function notePathIndex(entries: readonly VaultEntry[]): Map<string, VaultEntry> {
  if (cachedIndex && hasSamePaths(cachedIndex, entries)) return cachedIndex.byPath

  cachedIndex = {
    byPath: new Map(entries.map((entry) => [normalizeAbsolutePath(entry.path), entry])),
    rawPaths: entries.map((entry) => entry.path),
  }
  return cachedIndex.byPath
}

function linkSource(sourcePath: string, vault: MarkdownLinkVault): MarkdownLinkSource {
  const normalizedSource = normalizeAbsolutePath(sourcePath)
  const sourceEntry = notePathIndex(vault.entries).get(normalizedSource)
  return {
    directory: normalizedSource.slice(0, normalizedSource.lastIndexOf('/')),
    root: normalizeAbsolutePath(sourceEntry?.workspace?.path ?? vault.defaultRoot),
  }
}

function noteTarget(candidate: MarkdownLinkPath, source: MarkdownLinkSource, index: Map<string, VaultEntry>): string | null {
  const base = candidate.rootRelative ? source.root : source.directory
  const target = normalizeAbsolutePath(`${base}/${candidate.path}`)
  const isVaultNote = target.startsWith(`${source.root}/`) && /\.md$/i.test(target) && index.has(target)
  return isVaultNote ? target.slice(source.root.length + 1, -'.md'.length) : null
}

/** Outgoing-link targets for the destinations that name an existing note in the source note's vault. */
export function resolveMarkdownLinkTargets(
  destinations: readonly MarkdownLinkDestination[],
  sourcePath: string,
  vault: MarkdownLinkVault,
): string[] {
  const index = notePathIndex(vault.entries)
  const source = linkSource(sourcePath, vault)
  const targets: string[] = []
  let resumeAt = 0
  for (const { candidates, end, start } of destinations) {
    if (start < resumeAt) continue
    const target = candidates.map((candidate) => noteTarget(candidate, source, index)).find((value) => value !== null)
    if (!target) continue
    targets.push(target)
    resumeAt = end + 1
  }
  return targets
}

/** Shares the open vault's notes with the editor's live link sync. */
export function publishMarkdownLinkVault(vault: MarkdownLinkVault | null): void {
  publishedVault = vault
}

export function publishedMarkdownLinkVault(): MarkdownLinkVault | null {
  return publishedVault
}
