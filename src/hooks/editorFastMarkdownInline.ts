import { type MarkerRun, pairMarkerRuns, readMarkerRunAt } from './editorFastMarkdownMarkers'

export interface FastMarkdownTextStyles {
  bold?: boolean
  code?: boolean
  italic?: boolean
  strike?: boolean
}

export interface FastMarkdownInlineItem {
  type: 'link' | 'text'
  href?: string
  text?: string
  content?: FastMarkdownInlineItem[]
  styles?: FastMarkdownTextStyles
}

interface InlineLink {
  end: number
  href: string
  label: string
}

type StyleKey = keyof FastMarkdownTextStyles
type InlineMarkdownText = string
type MarkdownHref = string
type MarkdownToken = string
type TextIndex = number

type InlinePart =
  | { kind: 'code' | 'text'; text: InlineMarkdownText }
  | { kind: 'link'; link: InlineLink }
  | { kind: 'marker'; run: MarkerRun }

interface InlineParserState {
  index: TextIndex
  parts: InlinePart[]
  text: InlineMarkdownText
}

const DURABLE_MARKDOWN_TOKEN_PREFIX = '@@TOLARIA_'
const DURABLE_MARKDOWN_TOKEN_RE = /^@@TOLARIA_[A-Z_]+:[^@]+@@$/u
const INLINE_MARKER_RE = /[\\[`*_~@]/g
const TEXT_STYLE_KEYS: StyleKey[] = ['bold', 'code', 'italic', 'strike']

export function fastMarkdownTextItem(
  text: InlineMarkdownText,
  styles: FastMarkdownTextStyles = {},
): FastMarkdownInlineItem {
  return { type: 'text', text, styles }
}

function stylesEqual(left?: FastMarkdownTextStyles, right?: FastMarkdownTextStyles): boolean {
  return TEXT_STYLE_KEYS.every(style => Boolean(Reflect.get(left ?? {}, style)) === Boolean(Reflect.get(right ?? {}, style)))
}

function appendText(items: FastMarkdownInlineItem[], text: InlineMarkdownText, styles: FastMarkdownTextStyles): void {
  if (!text) return
  const previous = items.at(-1)
  if (previous?.type === 'text' && stylesEqual(previous.styles, styles)) {
    previous.text = `${previous.text ?? ''}${text}`
    return
  }
  items.push(fastMarkdownTextItem(text, { ...styles }))
}

function isEscaped(text: InlineMarkdownText, index: TextIndex): boolean {
  let slashCount = 0
  for (let cursor = index - 1; cursor >= 0 && text.charAt(cursor) === '\\'; cursor -= 1) {
    slashCount += 1
  }
  return slashCount % 2 === 1
}

function findUnescaped(text: InlineMarkdownText, needle: MarkdownToken, from: TextIndex): TextIndex {
  let index = text.indexOf(needle, from)
  while (index !== -1 && isEscaped(text, index)) index = text.indexOf(needle, index + needle.length)
  return index
}

function markdownLinkBounds(text: InlineMarkdownText, index: TextIndex): { hrefEnd: TextIndex; labelEnd: TextIndex } | null {
  if (text.charAt(index) !== '[' || isEscaped(text, index)) return null
  const labelEnd = findUnescaped(text, ']', index + 1)
  if (labelEnd === -1 || text.charAt(labelEnd + 1) !== '(') return null
  const hrefEnd = findUnescaped(text, ')', labelEnd + 2)
  return hrefEnd === -1 ? null : { hrefEnd, labelEnd }
}

function validMarkdownLinkHref(href: MarkdownHref): boolean {
  if (!href) return false
  if (!/\s/.test(href)) return true
  return href.startsWith('<') && href.endsWith('>')
}

function normalizedMarkdownLinkHref(href: MarkdownHref): MarkdownHref {
  return href.startsWith('<') && href.endsWith('>') ? href.slice(1, -1) : href
}

function readLinkAt(text: InlineMarkdownText, index: TextIndex): InlineLink | null {
  const bounds = markdownLinkBounds(text, index)
  if (!bounds) return null

  const href = text.slice(bounds.labelEnd + 2, bounds.hrefEnd).trim()
  if (!validMarkdownLinkHref(href)) return null
  return {
    end: bounds.hrefEnd + 1,
    href: normalizedMarkdownLinkHref(href),
    label: text.slice(index + 1, bounds.labelEnd),
  }
}

function isDurableMarkdownToken(text: InlineMarkdownText): boolean {
  return DURABLE_MARKDOWN_TOKEN_RE.test(text)
}

function readDurableMarkdownTokenAt(text: InlineMarkdownText, index: TextIndex): MarkdownToken | null {
  if (!text.startsWith(DURABLE_MARKDOWN_TOKEN_PREFIX, index)) return null
  const tokenEnd = text.indexOf('@@', index + DURABLE_MARKDOWN_TOKEN_PREFIX.length)
  if (tokenEnd === -1) return null
  const token = text.slice(index, tokenEnd + 2)
  return isDurableMarkdownToken(token) ? token : null
}

function appendDurableToken(state: InlineParserState): boolean {
  const token = readDurableMarkdownTokenAt(state.text, state.index)
  if (!token) return false
  state.parts.push({ kind: 'text', text: token })
  state.index += token.length
  return true
}

function appendLink(state: InlineParserState): boolean {
  const link = readLinkAt(state.text, state.index)
  if (!link) return false
  state.parts.push({ kind: 'link', link })
  state.index = link.end
  return true
}

function appendCode(state: InlineParserState): boolean {
  if (state.text.charAt(state.index) !== '`' || isEscaped(state.text, state.index)) return false
  const end = findUnescaped(state.text, '`', state.index + 1)
  if (end === -1) return false
  state.parts.push({ kind: 'code', text: state.text.slice(state.index + 1, end) })
  state.index = end + 1
  return true
}

function appendMarker(state: InlineParserState): boolean {
  const run = readMarkerRunAt(state.text, state.index)
  if (!run) return false
  state.parts.push({ kind: 'marker', run })
  state.index += run.length
  return true
}

function appendLiteralText(state: InlineParserState): void {
  const current = state.text.charAt(state.index)
  if (current !== '\\') {
    const end = findNextInlineMarker(state.text, state.index + 1)
    state.parts.push({ kind: 'text', text: state.text.slice(state.index, end) })
    state.index = end
    return
  }

  const hasEscapedCharacter = state.index + 1 < state.text.length
  state.parts.push({ kind: 'text', text: hasEscapedCharacter ? state.text.charAt(state.index + 1) : '\\' })
  state.index += hasEscapedCharacter ? 2 : 1
}

function findNextInlineMarker(text: InlineMarkdownText, from: TextIndex): TextIndex {
  INLINE_MARKER_RE.lastIndex = from
  return INLINE_MARKER_RE.exec(text)?.index ?? text.length
}

function readInlineParts(text: InlineMarkdownText): InlinePart[] {
  const state: InlineParserState = { index: 0, parts: [], text }
  while (state.index < state.text.length) {
    if (appendDurableToken(state)) continue
    if (appendLink(state)) continue
    if (appendCode(state)) continue
    if (appendMarker(state)) continue
    appendLiteralText(state)
  }
  return state.parts
}

/** Ends and starts the styles of a marker run. `active` holds the styles at each depth, the current ones last. */
function applyMarkerRun(items: FastMarkdownInlineItem[], active: FastMarkdownTextStyles[], run: MarkerRun): void {
  active.length -= run.closed
  appendText(items, run.character.repeat(run.unused), active.at(-1) ?? {})
  for (const style of run.opened) active.push({ ...active.at(-1), [style]: true })
}

function styledItems(parts: InlinePart[], outerStyles: FastMarkdownTextStyles): FastMarkdownInlineItem[] {
  const items: FastMarkdownInlineItem[] = []
  const active = [outerStyles]
  for (const part of parts) {
    const styles = active.at(-1) ?? {}
    if (part.kind === 'marker') applyMarkerRun(items, active, part.run)
    else if (part.kind === 'link') items.push({ type: 'link', href: part.link.href, content: parseFastMarkdownInline(part.link.label, styles) })
    else appendText(items, part.text, part.kind === 'code' ? { ...styles, code: true } : styles)
  }
  return items
}

export function parseFastMarkdownInline(
  text: InlineMarkdownText,
  styles: FastMarkdownTextStyles = {},
): FastMarkdownInlineItem[] {
  if (isDurableMarkdownToken(text)) return [fastMarkdownTextItem(text, styles)]
  const parts = readInlineParts(text)
  pairMarkerRuns(parts.flatMap(part => part.kind === 'marker' ? [part.run] : []))
  return styledItems(parts, styles)
}
