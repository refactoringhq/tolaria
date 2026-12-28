import { parseDocument, stringify } from 'yaml'
import { parseCollectionPresentation } from '../../../../src/shared/collectionPresentation'
import { convertBaseExpression, invertBaseFilterNode } from './mobileObsidianBaseExpressions'
import { orderedMobileSavedViews, parseMobileSavedViewFile } from './mobileSavedViews'
import type { MobileSavedView, MobileViewDefinition, MobileViewFilterNode } from './mobileWorkspaceModel'

const MAX_BASE_BYTES = 1_048_576
const NEVER_MATCHES: MobileViewFilterNode = { any: [] }
type BaseText = string
type BaseFileIndex = number

export type MobileBaseViewWarning = {
  expression: string
  kind: 'invalid_file' | 'unsupported_filter' | 'unsupported_formula'
}

export type MobileObsidianBaseView = MobileSavedView & { source: 'base'; warnings: MobileBaseViewWarning[] }

type BaseFileSource = { content: string; relativePath: string }
type RecordValue = Record<string, unknown>
type FilterWarning = (warning: MobileBaseViewWarning) => void

export function mobileObsidianBasesEnabled(storage: Pick<Storage, 'getItem'> | null = localStorageOrNull()): boolean {
  try {
    return storage?.getItem('ff_obsidian_bases') === 'true'
  } catch {
    return false
  }
}

export function parseMobileObsidianBaseFile(
  file: BaseFileSource,
  index: BaseFileIndex,
  enabled = mobileObsidianBasesEnabled()
): MobileObsidianBaseView | null {
  if (!enabled || !isVisibleBasePath(file.relativePath)) return null
  const filename = file.relativePath
  const basename = filename.split('/').at(-1) ?? `view-${index + 1}.base`
  const name = basename.replace(/\.base$/iu, '')
  if (new TextEncoder().encode(file.content).byteLength > MAX_BASE_BYTES) {
    return invalidBaseView(filename, name)
  }
  const document = readBaseDocument(file.content)
  if (!document) return invalidBaseView(filename, name)
  return parsedBaseView(filename, name, document)
}

export function parseMobileViewFile(file: BaseFileSource, index: BaseFileIndex): MobileSavedView | null {
  return file.relativePath.toLowerCase().endsWith('.base')
    ? parseMobileObsidianBaseFile(file, index)
    : parseMobileSavedViewFile(file, index)
}

export function isMobileBaseView(view: Pick<MobileSavedView, 'filename'>): boolean {
  return view.filename.toLowerCase().endsWith('.base')
}

export function isMobileBaseViewId(viewId: string): boolean {
  return viewId.startsWith('base-view-')
}

export function orderMobileViewsWithBases(views: MobileSavedView[]): MobileSavedView[] {
  return [
    ...orderedMobileSavedViews(views.filter((view) => !isMobileBaseView(view))),
    ...orderedMobileSavedViews(views.filter(isMobileBaseView))
  ]
}

export function mobileBaseViewHasWarnings(view: MobileSavedView & { warnings?: unknown }): boolean {
  return isRecord(view) && Array.isArray(view.warnings) && view.warnings.length > 0
}

function parsedBaseView(filename: BaseText, name: BaseText, document: RecordValue): MobileObsidianBaseView {
  const warnings: MobileBaseViewWarning[] = []
  const view = firstView(document.views)
  collectFormulaWarnings(document.formulas, warnings)
  const filters = baseViewFilters(document, view, (warning) => warnings.push(warning))
  const definition = baseViewDefinition(name, view, filters)
  return { definition, filename, id: `base-view-${viewSlug(filename)}`, source: 'base', warnings }
}

function invalidBaseView(filename: BaseText, name: BaseText): MobileObsidianBaseView {
  return {
    definition: { color: null, filters: { any: [] }, icon: null, name, sort: null },
    filename,
    id: `base-view-${viewSlug(filename)}`,
    source: 'base',
    warnings: [{ kind: 'invalid_file', expression: filename }]
  }
}

function readBaseDocument(content: string): RecordValue | null {
  try {
    const document = parseDocument(content, { prettyErrors: false, schema: 'core', strict: true })
    if (document.errors.length || document.warnings.length) return null
    const value: unknown = document.toJS({ maxAliasCount: 32 })
    return value == null ? {} : isRecord(value) ? value : null
  } catch {
    return null
  }
}

function firstView(value: unknown): RecordValue {
  if (!Array.isArray(value)) return {}
  return isRecord(value[0]) ? value[0] : {}
}

function collectFormulaWarnings(value: unknown, warnings: MobileBaseViewWarning[]): void {
  if (!isRecord(value)) return
  for (const [name, expression] of Object.entries(value)) {
    warnings.push({
      kind: 'unsupported_formula',
      expression: `${name}: ${typeof expression === 'string' ? expression : ''}`
    })
  }
}

function baseViewFilters(document: RecordValue, view: RecordValue, warn: FilterWarning) {
  const nodes = [document, view]
    .filter((source) => Object.hasOwn(source, 'filters'))
    .map((source) => convertBaseFilter(source.filters, warn))
  return { all: nodes }
}

function convertBaseFilter(value: unknown, warn: FilterWarning): MobileViewFilterNode {
  if (typeof value === 'string') return convertBaseExpression(value, warn)
  const group = baseFilterGroup(value)
  if (!group) return unsupportedFilter(value, warn)
  const { children, kind } = group
  const nodes = children.map((child) => convertBaseFilter(child, warn))
  if (kind === 'and') return { all: nodes }
  if (kind === 'or') return { any: nodes }
  const inverted = invertBaseFilterNode({ any: nodes })
  if (inverted) return inverted
  return unsupportedFilter(value, warn)
}

function baseFilterGroup(value: unknown): { children: unknown[]; kind: string } | null {
  if (!isRecord(value)) return null
  const entries = Object.entries(value)
  if (entries.length !== 1) return null
  const [kind, children] = entries[0]
  if (!['and', 'or', 'not'].includes(kind) || !Array.isArray(children)) return null
  return { children, kind }
}

function unsupportedFilter(value: unknown, warn: FilterWarning): MobileViewFilterNode {
  warn({ kind: 'unsupported_filter', expression: stringify(value).trim() })
  return NEVER_MATCHES
}

function baseViewDefinition(
  name: BaseText,
  view: RecordValue,
  filters: MobileViewDefinition['filters']
): MobileViewDefinition {
  const tolaria = isRecord(view.tolaria) ? view.tolaria : {}
  return {
    color: optionalText(tolaria.color),
    filters,
    icon: optionalText(tolaria.icon),
    listPropertiesDisplay: baseOrder(view.order),
    name,
    order: finiteNumber(tolaria.order),
    presentation: parseCollectionPresentation(tolaria.presentation),
    sort: baseSort(view.sort)
  }
}

function baseOrder(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => (typeof item === 'string' ? (noteProperty(item) ?? []) : []))
}

function baseSort(value: unknown): BaseText | null {
  const first = Array.isArray(value) ? value[0] : null
  if (!isRecord(first)) return null
  const property = optionalText(first.property)
  if (!property) return null
  const option = sortOption(property)
  if (!option) return null
  const direction = typeof first.direction === 'string' && first.direction.toLowerCase() === 'desc' ? 'desc' : 'asc'
  return `${option}:${direction}`
}

function sortOption(property: BaseText): BaseText | null {
  const builtIn: Record<string, string> = {
    'file.basename': 'title',
    'file.ctime': 'created',
    'file.mtime': 'modified',
    'file.name': 'title'
  }
  if (builtIn[property]) return builtIn[property]
  const name = noteProperty(property)
  return name ? (name === 'status' ? name : `property:${name}`) : null
}

function noteProperty(path: BaseText): BaseText | null {
  const property = path.startsWith('note.') ? path.slice(5) : path
  return property && !property.includes('.') && !property.startsWith('file.') ? property : null
}

function isVisibleBasePath(path: BaseText): boolean {
  return path.toLowerCase().endsWith('.base') && !path.split('/').some((part) => part.startsWith('.'))
}

function viewSlug(filename: BaseText): BaseText {
  return encodeURIComponent(filename)
}

function localStorageOrNull(): Pick<Storage, 'getItem'> | null {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage
  } catch {
    return null
  }
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
