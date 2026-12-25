import type { VaultEntry } from '../types'

export function normalizedSheetTarget(target: string): string {
  return target.trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
}

function withoutMarkdownExtension(value: string): string {
  return value.replace(/\.md$/i, '')
}

function normalizedEntryPath(entry: VaultEntry): string {
  return entry.path.replace(/\\/g, '/').replace(/\/+$/g, '').toLowerCase()
}

function entryFilenameStem(entry: VaultEntry): string {
  return withoutMarkdownExtension(entry.filename).toLowerCase()
}

function uniqueEntryResolution(matches: VaultEntry[]): { ambiguous: boolean; entry?: VaultEntry } {
  const unique = new Map(matches.map((entry) => [entry.path, entry]))
  if (unique.size === 0) return { ambiguous: false }
  if (unique.size > 1) return { ambiguous: true }
  return { ambiguous: false, entry: Array.from(unique.values())[0] }
}

function frontmatterTargetPathMatches(entries: VaultEntry[], target: string): VaultEntry[] {
  if (!target.includes('/')) return []

  const targetSuffixes = target.endsWith('.md') ? [`/${target}`] : [`/${target}`, `/${target}.md`]
  return entries.filter((entry) => targetSuffixes.some((suffix) => normalizedEntryPath(entry).endsWith(suffix)))
}

function frontmatterTargetSimpleMatchGroups(entries: VaultEntry[], target: string): VaultEntry[][] {
  const targetStem = withoutMarkdownExtension(target)
  const humanizedTarget = targetStem.replace(/-/g, ' ')
  return [
    entries.filter((entry) => entryFilenameStem(entry) === targetStem),
    entries.filter((entry) => entry.aliases.some((alias) => normalizedSheetTarget(alias) === target)),
    entries.filter((entry) => normalizedSheetTarget(entry.title) === target || normalizedSheetTarget(entry.title) === targetStem),
    humanizedTarget === targetStem ? [] : entries.filter((entry) => normalizedSheetTarget(entry.title) === humanizedTarget),
  ]
}

export function frontmatterReferenceEntryResolution(
  entries: VaultEntry[],
  target: string,
): { ambiguous: boolean; entry?: VaultEntry } {
  const normalizedTarget = normalizedSheetTarget(target)
  const pathResolution = uniqueEntryResolution(frontmatterTargetPathMatches(entries, normalizedTarget))
  if (pathResolution.ambiguous || pathResolution.entry) return pathResolution

  for (const matches of frontmatterTargetSimpleMatchGroups(entries, normalizedTarget)) {
    const resolution = uniqueEntryResolution(matches)
    if (resolution.ambiguous || resolution.entry) return resolution
  }
  return { ambiguous: false }
}
