import type { Node as ProsemirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

const CODE_BLOCK_TYPE = 'codeBlock'
const LINE_NUMBER_CLASS = 'editor__code-line-number'
const lineNumberPluginKey = new PluginKey<DecorationSet>('tolariaCodeBlockLineNumbers')

function lineStartOffsets(source: string): number[] {
  const offsets = [0]
  for (let offset = 0; offset < source.length; offset += 1) {
    if (source.charCodeAt(offset) === 10) offsets.push(offset + 1)
  }
  return offsets
}

function createLineNumberMarker(view: EditorView, lineNumber: number): HTMLElement {
  const marker = view.dom.ownerDocument.createElement('span')
  marker.className = LINE_NUMBER_CLASS
  marker.dataset.codeLineNumber = String(lineNumber)
  marker.setAttribute('aria-hidden', 'true')
  marker.setAttribute('contenteditable', 'false')
  return marker
}

function lineNumberWidget(position: number, lineNumber: number): Decoration {
  return Decoration.widget(position, (view) => createLineNumberMarker(view, lineNumber), {
    ignoreSelection: true,
    key: `code-line-${lineNumber}`,
    side: -1,
  })
}

function buildLineNumberDecorations(doc: ProsemirrorNode): DecorationSet {
  const decorations: Decoration[] = []
  doc.descendants((node, position) => {
    if (node.type.name !== CODE_BLOCK_TYPE) return true

    lineStartOffsets(node.textContent).forEach((offset, index) => {
      decorations.push(lineNumberWidget(position + 1 + offset, index + 1))
    })
    return false
  })
  return DecorationSet.create(doc, decorations)
}

function rangeHasCodeBlock(doc: ProsemirrorNode, from: number, to: number): boolean {
  let found = false
  doc.nodesBetween(from, Math.max(from, to), (node) => {
    found ||= node.type.name === CODE_BLOCK_TYPE
    return !found
  })
  return found
}

// A step touches a code block when its replaced range overlaps one, before or after the step.
function stepTouchesCodeBlock(transaction: Transaction, stepIndex: number): boolean {
  const before = transaction.docs.at(stepIndex) ?? transaction.before
  const after = transaction.docs.at(stepIndex + 1) ?? transaction.doc
  let touched = false
  transaction.mapping.maps.at(stepIndex)?.forEach((oldFrom, oldTo, newFrom, newTo) => {
    touched ||= rangeHasCodeBlock(before, oldFrom, oldTo) || rangeHasCodeBlock(after, newFrom, newTo)
  })
  return touched
}

function transactionTouchesCodeBlock(transaction: Transaction): boolean {
  return transaction.steps.some((_, stepIndex) => stepTouchesCodeBlock(transaction, stepIndex))
}

// Typing outside every code block only shifts the markers, so they are mapped instead of rebuilt.
// Rebuilding gave each of a long block's markers a new decoration and ProseMirror redrew them all
// on every key (TOL-537).
function nextLineNumberDecorations(transaction: Transaction, decorations: DecorationSet): DecorationSet {
  return transactionTouchesCodeBlock(transaction)
    ? buildLineNumberDecorations(transaction.doc)
    : decorations.map(transaction.mapping, transaction.doc)
}

export function createCodeBlockLineNumberPlugin(): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: lineNumberPluginKey,
    props: {
      decorations: (state) => lineNumberPluginKey.getState(state) ?? DecorationSet.empty,
    },
    state: {
      init: (_, state) => buildLineNumberDecorations(state.doc),
      apply: nextLineNumberDecorations,
    },
  })
}
