import type { VaultEntry } from '../../types'
import type { ParsedFrontmatter } from '../../utils/frontmatter'
import { containsWikilinks } from '../DynamicPropertiesPanel'
import type { FrontmatterValue } from '../Inspector'
import {
  resolveEntry,
  canonicalWikilinkTargetForEntry,
  canonicalWikilinkTargetForTitle,
  formatWikilinkRef,
} from '../../utils/wikilink'
import { isWikilink } from './shared'
import { canonicalFrontmatterKey } from '../../utils/systemMetadata'

const RELATIONSHIP_SCHEMA_KEYS = new Set(['belongs_to', 'related_to', 'has'])

export type RelationshipEntryGroup = {
  key: string
  refs: string[]
}

export type PropertyAdder = (key: string, value: FrontmatterValue) => void
export type NoteCreator = (title: string) => Promise<boolean>

export type RelationshipPanelEditHandlers = {
  onAddProperty?: PropertyAdder
  onAddPropertyAfterCreate?: PropertyAdder
  onUpdateProperty?: PropertyAdder
  onUpdatePropertyAfterCreate?: PropertyAdder
  onDeleteProperty?: (key: string) => void
}

export interface RelationshipLookupContext {
  entries: VaultEntry[]
  sourceEntry?: VaultEntry
  vaultPath: string
}

interface SearchDropdownArgs {
  focused: boolean
  trimmed: string
  resultCount: number
  showCreate: boolean
}

interface TitleSelectionState {
  showCreate: boolean
  selectedIndex: number
  createIndex: number
  trimmed: string
}

export type RelationshipSelection = TitleSelectionState & {
  selectedEntry?: VaultEntry
  onCreate?: (title: string) => void
  onSelectEntry?: (entry: VaultEntry) => void
  onFallback?: () => void
}

/** Check whether any entry resolves for the given title (exact match via wikilink resolution). */
export function hasExactTitleMatch({ entries, title }: { entries: VaultEntry[]; title: string }): boolean {
  return resolveEntry(entries, title) !== undefined
}

export function inferVaultPath(entries: VaultEntry[]): string {
  if (entries.length === 0) return ''
  const segments = entries.map((entry) => entry.path.split('/').slice(0, -1))
  const prefix: string[] = []
  const maxDepth = Math.min(...segments.map((parts) => parts.length))
  for (let i = 0; i < maxDepth; i += 1) {
    const segment = segments.at(0)?.at(i)
    if (segment !== undefined && segments.every((parts) => parts.at(i) === segment)) prefix.push(segment)
    else break
  }
  return prefix.join('/')
}

export function canonicalRefForEntry({
  entry,
  sourceEntry,
  vaultPath,
}: { entry: VaultEntry } & RelationshipLookupContext): string {
  return formatWikilinkRef(canonicalWikilinkTargetForEntry(entry, vaultPath, sourceEntry))
}

export function canonicalRefForTitle({
  title,
  entries,
  sourceEntry,
  vaultPath,
}: { title: string } & RelationshipLookupContext): string {
  return formatWikilinkRef(canonicalWikilinkTargetForTitle(title, entries, vaultPath, sourceEntry))
}

export function shouldShowSearchDropdown({ focused, trimmed, resultCount, showCreate }: SearchDropdownArgs): boolean {
  return focused && trimmed.length > 0 && (resultCount > 0 || showCreate)
}

function shouldCreateRelationship({ showCreate, selectedIndex, createIndex, trimmed }: TitleSelectionState): boolean {
  return showCreate && selectedIndex === createIndex && trimmed.length > 0
}

export function confirmRelationshipSelection(selection: RelationshipSelection): void {
  if (shouldCreateRelationship(selection)) {
    selection.onCreate?.(selection.trimmed)
    return
  }
  if (selection.selectedEntry !== undefined) {
    selection.onSelectEntry?.(selection.selectedEntry)
    return
  }
  selection.onFallback?.()
}

function wikilinkRefsFromValue(value: FrontmatterValue): string[] {
  const values = Array.isArray(value) ? value : [value]
  return values.filter((item): item is string => typeof item === 'string' && isWikilink(item))
}

export function extractRelationshipRefs(frontmatter: ParsedFrontmatter): RelationshipEntryGroup[] {
  return Object.entries(frontmatter)
    .filter(([key, value]) => key !== 'Type' && containsWikilinks(value))
    .map(([key, value]) => ({ key, refs: wikilinkRefsFromValue(value) }))
    .filter(({ refs }) => refs.length > 0)
}

function findTypeEntry(entries: VaultEntry[], entry?: VaultEntry): VaultEntry | undefined {
  if (!entry?.isA || entry.isA === 'Type') return undefined
  return entries.find((candidate) => candidate.isA === 'Type' && candidate.title === entry.isA)
}

function isRelationshipSchemaKey(key: string): boolean {
  return RELATIONSHIP_SCHEMA_KEYS.has(canonicalFrontmatterKey(key))
}

function buildTakenRelationshipKeys(
  frontmatter: ParsedFrontmatter,
  relationshipEntries: RelationshipEntryGroup[],
): Set<string> {
  const takenKeys = new Set(Object.keys(frontmatter).map(canonicalFrontmatterKey))
  for (const group of relationshipEntries) takenKeys.add(canonicalFrontmatterKey(group.key))
  takenKeys.add('type')
  return takenKeys
}

function typeDerivedCandidateKeys(typeEntry: VaultEntry): string[] {
  const relationshipKeys = Object.entries(typeEntry.relationships ?? {})
    .filter(([, refs]) => refs.length > 0)
    .map(([key]) => key)
  const schemaKeys = Object.keys(typeEntry.properties ?? {}).filter(isRelationshipSchemaKey)
  return [...relationshipKeys, ...schemaKeys]
}

export function buildTypeDerivedRelationshipEntries({
  entry,
  entries,
  frontmatter,
  relationshipEntries,
}: {
  entry?: VaultEntry
  entries: VaultEntry[]
  frontmatter: ParsedFrontmatter
  relationshipEntries: RelationshipEntryGroup[]
}): RelationshipEntryGroup[] {
  const typeEntry = findTypeEntry(entries, entry)
  if (!typeEntry) return []

  const takenKeys = buildTakenRelationshipKeys(frontmatter, relationshipEntries)
  const result: RelationshipEntryGroup[] = []
  for (const key of typeDerivedCandidateKeys(typeEntry)) {
    const canonicalKey = canonicalFrontmatterKey(key)
    if (takenKeys.has(canonicalKey)) continue
    takenKeys.add(canonicalKey)
    result.push({ key, refs: [] })
  }
  return result
}

export function relationshipRefsForKey(relationshipEntries: RelationshipEntryGroup[], key: string): string[] | undefined {
  return relationshipEntries.find((group) => group.key === key)?.refs
}

export function updateRefsForRemoval(refs: string[], refToRemove: string): FrontmatterValue | null {
  const remaining = refs.filter((r) => r !== refToRemove)
  if (remaining.length === 0) return null
  return remaining.length === 1 ? remaining[0] : remaining
}

export function updateRefsForAddition(refs: string[], refToAdd: string): FrontmatterValue | false {
  if (refs.includes(refToAdd)) return false
  const updated = [...refs, refToAdd]
  return updated.length === 1 ? updated[0] : updated
}
