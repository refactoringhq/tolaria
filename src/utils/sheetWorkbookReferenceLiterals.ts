import { splitSheetDocument } from './sheetCsv'
import type {
  SheetExternalFrontmatterReference,
  SheetExternalLineReference,
} from './sheetExternalReferences'
import { resolveSheetFrontmatterProperty } from './sheetFrontmatterProperties'
import { notePathsMatch } from './notePathIdentity'
import type { VaultEntry } from '../types'
import { resolveSheetEntry } from './sheetWorkbookEntryResolution'
import { frontmatterReferenceEntryResolution } from './sheetWorkbookFrontmatterTargets'
import type { SheetExternalFormulaContext } from './sheetWorkbookShared'

const NUMERIC_MANTISSA_PATTERNS = [/^\d+$/, /^\d+\.\d+$/, /^\.\d+$/]
const NUMERIC_EXPONENT_PATTERN = /^[+-]?\d+$/
const PERCENT_BODY_PATTERNS = [/^-?[$€£]?\s*[\d,]+$/, /^-?[$€£]?\s*[\d,]+\.\d+$/]

/** Same language as `-?(digits[.digits] | .digits)(e[+-]digits)?`, written without nested quantifiers. */
function isProbablyNumericFormulaLiteral({ value }: { value: string }): boolean {
  const unsigned = value.startsWith('-') ? value.slice(1) : value
  const exponentAt = unsigned.search(/e/i)
  const mantissa = exponentAt < 0 ? unsigned : unsigned.slice(0, exponentAt)
  if (!NUMERIC_MANTISSA_PATTERNS.some((pattern) => pattern.test(mantissa))) return false
  return exponentAt < 0 || NUMERIC_EXPONENT_PATTERN.test(unsigned.slice(exponentAt + 1))
}

function isPercentFormulaLiteral(value: string): boolean {
  if (!value.endsWith('%')) return false
  const body = value.slice(0, -1)
  return PERCENT_BODY_PATTERNS.some((pattern) => pattern.test(body))
}

export function normalizedNumericFormulaLiteral({ value }: { value: string }): string | null {
  const trimmed = value.trim()
  if (trimmed === '') return '0'
  if (isProbablyNumericFormulaLiteral({ value: trimmed })) return trimmed

  if (isPercentFormulaLiteral(trimmed)) {
    const parsed = Number.parseFloat(trimmed.replace(/[$€£,\s%]/g, ''))
    if (Number.isFinite(parsed)) return String(parsed / 100)
  }

  const normalized = trimmed.replace(/^[$€£]\s*/, '').replace(/,/g, '')
  if (isProbablyNumericFormulaLiteral({ value: normalized })) return normalized
  return null
}

export function textFormulaLiteral({ value }: { value: string }): string {
  return JSON.stringify(value)
}

function frontmatterFormulaLiteral(value: boolean | number | string): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NA()'
  if (typeof value === 'boolean') return value ? 'TRUE()' : 'FALSE()'
  return textFormulaLiteral({ value })
}

function lineFormulaLiteral(value: string): string {
  return normalizedNumericFormulaLiteral({ value }) ?? textFormulaLiteral({ value })
}

function resolveExternalFrontmatterEntry(
  reference: SheetExternalFrontmatterReference,
  context: SheetExternalFormulaContext,
): { ambiguous: boolean; entry?: VaultEntry } {
  const resolution = frontmatterReferenceEntryResolution(context.entries, reference.target)
  if (resolution.ambiguous || resolution.entry) return resolution

  const entry = resolveSheetEntry(
    context.entries,
    reference.target,
    context.sourceEntry,
    context.entryResolutionCache,
  )
  return { ambiguous: false, entry }
}

export function resolveExternalFrontmatterReference(
  reference: SheetExternalFrontmatterReference,
  context: SheetExternalFormulaContext,
): string {
  const resolution = resolveExternalFrontmatterEntry(reference, context)
  if (resolution.ambiguous || !resolution.entry) return 'NA()'

  const content = context.contentsByPath.get(resolution.entry.path)
  if (content === undefined) return 'NA()'

  const value = resolveSheetFrontmatterProperty(content, reference.path)
  return value === null ? 'NA()' : frontmatterFormulaLiteral(value)
}

function bodyLine(content: string, line: number): string | null {
  const lines = splitSheetDocument(content).body.split(/\r\n|\r|\n/)
  return lines[line - 1] ?? null
}

export function resolveExternalLineReference(
  reference: SheetExternalLineReference,
  context: SheetExternalFormulaContext,
): string {
  const entry = resolveSheetEntry(
    context.entries,
    reference.target,
    context.sourceEntry,
    context.entryResolutionCache,
  )
  if (!entry) return 'NA()'

  const content = notePathsMatch(entry.path, context.currentPath)
    ? context.contentsByPath.get(context.currentPath)
    : context.contentsByPath.get(entry.path)
  if (content === undefined) return 'NA()'

  const line = bodyLine(content, reference.line)
  return line === null ? 'NA()' : lineFormulaLiteral(line)
}

export function localSheetCellReference(
  columnAbsolute: string,
  rawColumn: string,
  rowAbsolute: string,
  row: string,
): string {
  return `${columnAbsolute}${rawColumn.toUpperCase()}${rowAbsolute}${row}`
}
