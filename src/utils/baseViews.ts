import { readFeatureFlag } from '../hooks/useFeatureFlag'
import type { VaultChromeOps } from '../lib/vaultBackend/types'
import type { SavedViewWarning, ViewFile } from '../types'
import { normalizeViewFiles } from './vaultMetadataNormalization'

/** Obsidian `.base` files read as saved Views (ADR 0317). On in Alpha builds, off in Stable builds. */
export const OBSIDIAN_BASES_FLAG = 'obsidian_bases'

const BASE_VIEW_EXTENSION = '.base'
const WARNING_KINDS = new Set<SavedViewWarning['kind']>(['invalid_file', 'unsupported_filter', 'unsupported_formula'])

/** `.base` Views are read-only: Tolaria never saves, reorders, renames or deletes them. */
export function isBaseViewFilename(filename: string): boolean {
  return filename.toLowerCase().endsWith(BASE_VIEW_EXTENSION)
}

export function isReadOnlyView(view: Pick<ViewFile, 'filename'>): boolean {
  return isBaseViewFilename(view.filename)
}

function normalizeWarning(raw: unknown): SavedViewWarning | null {
  if (!raw || typeof raw !== 'object') return null
  const { kind, expression } = raw as Record<string, unknown>
  if (!WARNING_KINDS.has(kind as SavedViewWarning['kind'])) return null
  return { kind: kind as SavedViewWarning['kind'], expression: typeof expression === 'string' ? expression : '' }
}

function rawWarnings(raw: unknown): unknown[] {
  const warnings = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).warnings : null
  return Array.isArray(warnings) ? warnings : []
}

function normalizeBaseViewFile(rawView: unknown): ViewFile[] {
  return normalizeViewFiles([rawView]).map((view) => ({
    ...view,
    source: 'base' as const,
    warnings: rawWarnings(rawView).map(normalizeWarning).filter((warning) => warning !== null),
  }))
}

export function normalizeBaseViewFiles(rawViews: unknown): ViewFile[] {
  if (!Array.isArray(rawViews)) return []
  return rawViews.flatMap(normalizeBaseViewFile).filter((view) => isBaseViewFilename(view.filename))
}

/** Adds the vault's `.base` Views after its YAML Views when the `obsidian_bases` flag is on. */
export async function withBaseViews(chrome: VaultChromeOps, yamlViews: ViewFile[]): Promise<ViewFile[]> {
  if (!readFeatureFlag(OBSIDIAN_BASES_FLAG) || !chrome.listBaseViews) return yamlViews
  const baseViews = await chrome.listBaseViews().then(normalizeBaseViewFiles).catch(() => [])
  return [...yamlViews, ...baseViews]
}

export function baseViewWarningDetails(view: Pick<ViewFile, 'warnings'>): string | null {
  const expressions = (view.warnings ?? []).map((warning) => warning.expression).filter(Boolean)
  if (!view.warnings?.length) return null
  return expressions.join('; ')
}
