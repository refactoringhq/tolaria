import { moveLineDown, moveLineUp } from '@codemirror/commands'
import { EditorSelection, type EditorState, type SelectionRange } from '@codemirror/state'
import type { EditorView, KeyBinding } from '@codemirror/view'

type ParagraphDirection = 'up' | 'down'

/** ⌥↑/⌥↓ in macOS text views: the paragraph edge first, then the next paragraph's edge. */
function paragraphEdge(state: EditorState, head: number, direction: ParagraphDirection): number {
  const line = state.doc.lineAt(head)
  if (direction === 'up') {
    if (head > line.from || line.number === 1) return line.from
    return state.doc.line(line.number - 1).from
  }
  if (head < line.to || line.number === state.doc.lines) return line.to
  return state.doc.line(line.number + 1).to
}

function moveByParagraph(direction: ParagraphDirection, extend: boolean) {
  return (view: EditorView): boolean => {
    const moveRange = (range: SelectionRange) => {
      const head = paragraphEdge(view.state, range.head, direction)
      return extend ? EditorSelection.range(range.anchor, head) : EditorSelection.cursor(head)
    }
    const { mainIndex, ranges } = view.state.selection
    view.dispatch({
      selection: EditorSelection.create(ranges.map(moveRange), mainIndex),
      scrollIntoView: true,
      userEvent: 'select',
    })
    return true
  }
}

export const macosTextKeymap: readonly KeyBinding[] = [
  { key: 'Alt-ArrowUp', run: moveByParagraph('up', false), shift: moveByParagraph('up', true) },
  { key: 'Alt-ArrowDown', run: moveByParagraph('down', false), shift: moveByParagraph('down', true) },
  { key: 'Ctrl-Meta-ArrowUp', run: moveLineUp, preventDefault: true },
  { key: 'Ctrl-Meta-ArrowDown', run: moveLineDown, preventDefault: true },
  // Plain text has no underline. Without this ⌘U undoes the selection.
  { key: 'Meta-u', run: () => true },
]

const BOLD_MARKER = '**'
const ITALIC_MARKER = '*'
type EmphasisMarker = typeof BOLD_MARKER | typeof ITALIC_MARKER

/** Asterisks on both sides of the text: 1 is italic, 2 is bold, 3 is both. */
function surroundingAsterisks(state: EditorState, from: number, to: number): number {
  const before = /\**$/u.exec(state.sliceDoc(Math.max(0, from - 3), from))?.[0].length ?? 0
  const after = /^\**/u.exec(state.sliceDoc(to, to + 3))?.[0].length ?? 0
  return Math.min(before, after)
}

function withoutOuterAsterisks(state: EditorState, range: SelectionRange): { from: number; to: number } {
  const text = state.sliceDoc(range.from, range.to)
  const inner = /^(\*{1,3})([^*][\s\S]*?)\1$/u.exec(text)
  if (!inner) return { from: range.from, to: range.to }
  return { from: range.from + inner[1].length, to: range.to - inner[1].length }
}

function hasEmphasis(asterisks: number, marker: EmphasisMarker): boolean {
  return marker === BOLD_MARKER ? asterisks >= 2 : asterisks % 2 === 1
}

function toggleEmphasis(marker: EmphasisMarker) {
  return (view: EditorView): boolean => {
    const { state } = view
    const changes = state.changeByRange((range) => {
      const { from, to } = withoutOuterAsterisks(state, range)
      if (hasEmphasis(surroundingAsterisks(state, from, to), marker)) {
        return {
          changes: [{ from: from - marker.length, to: from }, { from: to, to: to + marker.length }],
          range: EditorSelection.range(from - marker.length, to - marker.length),
        }
      }
      return {
        changes: [{ from, insert: marker }, { from: to, insert: marker }],
        range: EditorSelection.range(from + marker.length, to + marker.length),
      }
    })
    view.dispatch(state.update(changes, { scrollIntoView: true, userEvent: 'input' }))
    return true
  }
}

export const macosMarkdownKeymap: readonly KeyBinding[] = [
  { key: 'Meta-b', run: toggleEmphasis(BOLD_MARKER) },
  { key: 'Meta-i', run: toggleEmphasis(ITALIC_MARKER) },
]
