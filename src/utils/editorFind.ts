import { compileSafeUserRegex } from './safeRegex'

export interface EditorFindOptions {
  caseSensitive: boolean
  regex: boolean
}

export interface EditorFindMatch {
  from: number
  text: string
  to: number
}

export interface EditorFindResult {
  error: string | null
  matches: EditorFindMatch[]
}

export interface EditorFindChange {
  from: number
  insert: string
  to: number
}

/** Text the user typed into the find field. */
export type EditorFindQuery = string
/** Replacement text (may contain `$1`-style references in regex mode). */
export type EditorFindReplacement = string
/** Full document text searched by the find bar. */
export type EditorFindDocumentText = string
/** Zero-based position of the active match. */
export type EditorFindIndex = number
/** Number of matches currently found. */
export type EditorFindMatchCount = number

type CompiledPattern =
  | { error: string; pattern: null }
  | { error: null; pattern: RegExp | null }

function escapeRegExp(value: EditorFindQuery): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

type FindPatternScope = 'global' | 'single'

function findPatternFlags(options: EditorFindOptions, scope: FindPatternScope): string {
  return `${scope === 'global' ? 'g' : ''}${options.caseSensitive ? '' : 'i'}`
}

function compileFindPattern(
  query: EditorFindQuery,
  options: EditorFindOptions,
  scope: FindPatternScope,
): CompiledPattern {
  if (query.length === 0) return { error: null, pattern: null }

  const source = options.regex ? query : escapeRegExp(query)
  const flags = findPatternFlags(options, scope)

  const compiled = compileSafeUserRegex(source, flags)
  if (compiled.ok) return { error: null, pattern: compiled.pattern }
  return { error: compiled.reason === 'invalid' ? 'Invalid regex' : 'Unsafe regex', pattern: null }
}

export function findEditorMatches(
  documentText: EditorFindDocumentText,
  query: EditorFindQuery,
  options: EditorFindOptions,
): EditorFindResult {
  const compiled = compileFindPattern(query, options, 'global')
  if (compiled.error) return { error: compiled.error, matches: [] }
  if (!compiled.pattern) return { error: null, matches: [] }

  const matches: EditorFindMatch[] = []
  let match = compiled.pattern.exec(documentText)

  while (match !== null) {
    if (match[0].length === 0) {
      return { error: 'Regex must match text', matches: [] }
    }

    matches.push({
      from: match.index,
      text: match[0],
      to: match.index + match[0].length,
    })
    match = compiled.pattern.exec(documentText)
  }

  return { error: null, matches }
}

export function clampEditorFindIndex(index: EditorFindIndex, matchCount: EditorFindMatchCount): EditorFindIndex {
  if (matchCount <= 0) return 0
  return Math.min(Math.max(index, 0), matchCount - 1)
}

export function nextEditorFindIndex(
  index: EditorFindIndex,
  matchCount: EditorFindMatchCount,
  direction: 1 | -1,
): EditorFindIndex {
  if (matchCount <= 0) return 0
  return (clampEditorFindIndex(index, matchCount) + direction + matchCount) % matchCount
}

export function replacementForEditorFindMatch(
  match: EditorFindMatch,
  query: EditorFindQuery,
  replacement: EditorFindReplacement,
  options: EditorFindOptions,
): string {
  if (!options.regex) return replacement

  const compiled = compileFindPattern(query, options, 'single')
  if (!compiled.pattern) return replacement

  return match.text.replace(compiled.pattern, replacement)
}

export function buildEditorFindReplacementChange(
  match: EditorFindMatch,
  query: EditorFindQuery,
  replacement: EditorFindReplacement,
  options: EditorFindOptions,
): EditorFindChange {
  return {
    from: match.from,
    insert: replacementForEditorFindMatch(match, query, replacement, options),
    to: match.to,
  }
}

export function buildEditorFindReplacementChanges(
  matches: readonly EditorFindMatch[],
  query: EditorFindQuery,
  replacement: EditorFindReplacement,
  options: EditorFindOptions,
): EditorFindChange[] {
  return matches.map((match) => (
    buildEditorFindReplacementChange(match, query, replacement, options)
  ))
}
