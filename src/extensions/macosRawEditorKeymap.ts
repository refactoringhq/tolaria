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

export const macosParagraphKeymap: readonly KeyBinding[] = [
  { key: 'Alt-ArrowUp', run: moveByParagraph('up', false), shift: moveByParagraph('up', true) },
  { key: 'Alt-ArrowDown', run: moveByParagraph('down', false), shift: moveByParagraph('down', true) },
  { key: 'Ctrl-Meta-ArrowUp', run: moveLineUp, preventDefault: true },
  { key: 'Ctrl-Meta-ArrowDown', run: moveLineDown, preventDefault: true },
]
