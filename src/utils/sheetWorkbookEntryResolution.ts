import type { VaultEntry } from '../types'
import { splitSheetDocument } from './sheetCsv'
import {
  extractSheetExternalReferenceTargets,
  hasSheetExternalFrontmatterReferences as bodyHasExternalFrontmatterReferences,
  hasSheetExternalLineReferences as bodyHasExternalLineReferences,
} from './sheetExternalReferences'
import type { SheetExternalFormulaWorkerDependency } from './sheetExternalFormulaWorker'
import { notePathsMatch } from './notePathIdentity'
import { resolveEntry } from './wikilink'
import { MAX_EXTERNAL_FORMULA_DEPTH } from './sheetWorkbookShared'

interface ExternalDependencyQueueItem {
  body: string
  depth: number
  sourceEntry: VaultEntry | null
}

export function sheetHasExternalFormulaReferences(content: string): boolean {
  return extractSheetExternalReferenceTargets(splitSheetDocument(content).body).length > 0
}

export function sheetHasExternalFrontmatterReferences(content: string): boolean {
  return bodyHasExternalFrontmatterReferences({ value: splitSheetDocument(content).body })
}

export function sheetHasExternalLineReferences(content: string): boolean {
  return bodyHasExternalLineReferences({ value: splitSheetDocument(content).body })
}

function hashSheetWorkerString({ seed, value }: { seed: number; value: string }): number {
  let hash = seed
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619)
  }
  return hash >>> 0
}

export function sheetExternalFormulaWorkerSignature({
  content,
  dependencies,
  path,
}: {
  content: string
  dependencies: SheetExternalFormulaWorkerDependency[]
  path: string
}): string {
  let hash = hashSheetWorkerString({ seed: 2166136261, value: path })
  hash = hashSheetWorkerString({ seed: hash, value: content })
  for (const dependency of [...dependencies].sort((left, right) => left.entry.path.localeCompare(right.entry.path))) {
    hash = hashSheetWorkerString({ seed: hash, value: dependency.entry.path })
    hash = hashSheetWorkerString({ seed: hash, value: dependency.content })
  }
  return `${path}:${hash.toString(16)}`
}

function sheetEntryResolutionCacheKey({
  sourceEntry,
  target,
}: {
  sourceEntry?: VaultEntry | null
  target: string
}): string {
  return `${sourceEntry?.path ?? ''}\n${target}`
}

export function resolveSheetEntry(
  entries: VaultEntry[],
  target: string,
  sourceEntry?: VaultEntry | null,
  cache?: Map<string, VaultEntry | null>,
): VaultEntry | undefined {
  const cacheKey = sheetEntryResolutionCacheKey({ sourceEntry, target })
  if (cache?.has(cacheKey)) return cache.get(cacheKey) ?? undefined

  const entry = resolveEntry(entries, target, sourceEntry ?? undefined)
    ?? (sourceEntry ? resolveEntry([sourceEntry], target, sourceEntry) : undefined)
  cache?.set(cacheKey, entry ?? null)
  return entry
}

function sheetReferenceTargets({ body }: { body: string }): Set<string> {
  return new Set(extractSheetExternalReferenceTargets(body))
}

function enqueueNestedDependency({
  contentsByPath,
  entry,
  item,
  queue,
  visitedBodies,
}: {
  contentsByPath: Map<string, string>
  entry: VaultEntry
  item: ExternalDependencyQueueItem
  queue: ExternalDependencyQueueItem[]
  visitedBodies: Set<string>
}): void {
  if (visitedBodies.has(entry.path) || item.depth >= MAX_EXTERNAL_FORMULA_DEPTH) return

  const nestedContent = contentsByPath.get(entry.path)
  if (nestedContent === undefined) return

  visitedBodies.add(entry.path)
  queue.push({
    body: splitSheetDocument(nestedContent).body,
    depth: item.depth + 1,
    sourceEntry: entry,
  })
}

export function resolveExternalSheetDependencyEntries({
  content,
  contentsByPath,
  currentPath,
  entries,
  sourceEntry,
}: {
  content: string
  contentsByPath: Map<string, string>
  currentPath: string
  entries: VaultEntry[]
  sourceEntry: VaultEntry | null
}): VaultEntry[] {
  const resolved = new Map<string, VaultEntry>()
  const resolutionCache = new Map<string, VaultEntry | null>()
  const visitedBodies = new Set<string>([currentPath])
  const queue: ExternalDependencyQueueItem[] = [{
    body: splitSheetDocument(content).body,
    depth: 0,
    sourceEntry,
  }]

  for (let index = 0; index < queue.length; index += 1) {
    const item = queue.at(index)
    if (!item || item.depth > MAX_EXTERNAL_FORMULA_DEPTH) continue

    for (const target of sheetReferenceTargets({ body: item.body })) {
      const entry = resolveSheetEntry(entries, target, item.sourceEntry, resolutionCache)
      if (!entry || notePathsMatch(entry.path, currentPath)) continue

      resolved.set(entry.path, entry)
      enqueueNestedDependency({ contentsByPath, entry, item, queue, visitedBodies })
    }
  }

  return Array.from(resolved.values())
}

export function resolveExternalSheetEntriesForFormula(
  formula: string,
  entries: VaultEntry[],
  sourceEntry: VaultEntry | null,
  currentPath: string,
): VaultEntry[] {
  const resolved = new Map<string, VaultEntry>()
  const resolutionCache = new Map<string, VaultEntry | null>()
  for (const target of extractSheetExternalReferenceTargets(formula)) {
    const entry = resolveSheetEntry(entries, target, sourceEntry, resolutionCache)
    if (!entry) continue
    if (notePathsMatch(entry.path, currentPath)) continue
    resolved.set(entry.path, entry)
  }
  return Array.from(resolved.values())
}
