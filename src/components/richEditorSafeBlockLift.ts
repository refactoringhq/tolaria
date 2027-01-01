import { createExtension } from '@blocknote/core'
import { Fragment, NodeRange, type NodeType, Slice } from '@tiptap/pm/model'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { canJoin, liftTarget, ReplaceAroundStep } from '@tiptap/pm/transform'

// BlockNote lifts nested blocks with prosemirror-schema-list's liftListItem.
// When the last lifted block already has children and siblings follow it,
// that command gives the block a second child group, which `blockContainer`
// (`blockContent blockGroup?`) rejects with "Invalid content for node
// blockContainer" (TOL-692). This lift appends those siblings to the block's
// existing child group instead, so every block and its children are kept.

interface BlockLiftTypes {
  group: NodeType
  item: NodeType
}

interface BlockLiftEditor {
  pmSchema: { nodes: Record<string, NodeType> }
  transact: <T>(callback: (tr: Transaction) => T) => T
  unnestBlock: () => void
}

type SelectionSource = Pick<EditorState, 'selection'>

function liftTypes(editor: BlockLiftEditor): BlockLiftTypes {
  return {
    group: editor.pmSchema.nodes.blockGroup,
    item: editor.pmSchema.nodes.blockContainer,
  }
}

function nestedBlockRange({ selection }: SelectionSource, { item }: BlockLiftTypes): NodeRange | null {
  const { $from, $to } = selection
  const range = $from.blockRange($to, (node) => node.childCount > 0 && node.firstChild?.type === item)
  if (!range || range.depth < 1) return null
  return $from.node(range.depth - 1).type === item ? range : null
}

function liftedRangeKeepsSiblings(range: NodeRange): boolean {
  return range.end < range.$to.end(range.depth)
}

function lastLiftedBlockHasChildren(range: NodeRange, { group }: BlockLiftTypes): boolean {
  return range.parent.child(range.endIndex - 1).lastChild?.type === group
}

/** True when the stock lift of the selected nested blocks would throw. */
export function nestedLiftNeedsChildGroupMerge(state: SelectionSource, types: BlockLiftTypes): boolean {
  const range = nestedBlockRange(state, types)
  return range !== null && liftedRangeKeepsSiblings(range) && lastLiftedBlockHasChildren(range, types)
}

function moveFollowingSiblingsUnderLastBlock(tr: Transaction, range: NodeRange, types: BlockLiftTypes): NodeRange {
  const { end } = range
  const endOfList = range.$to.end(range.depth)
  const mergesIntoChildren = lastLiftedBlockHasChildren(range, types)
  const wrapper = Fragment.from(types.item.create(null, types.group.create()))
  const step = mergesIntoChildren
    ? new ReplaceAroundStep(end - 2, endOfList, end, endOfList, new Slice(wrapper, 2, 0), 0, true)
    : new ReplaceAroundStep(end - 1, endOfList, end, endOfList, new Slice(wrapper, 1, 0), 1, true)
  tr.step(step)
  return new NodeRange(tr.doc.resolve(range.$from.pos), tr.doc.resolve(endOfList), range.depth)
}

function joinLiftedBlockWithNextSibling(tr: Transaction, end: number): void {
  const $after = tr.doc.resolve(tr.mapping.map(end, -1) - 1)
  if (canJoin(tr.doc, $after.pos) && $after.nodeBefore?.type === $after.nodeAfter?.type) tr.join($after.pos)
}

/** Lifts the selected nested blocks one level, keeping all their children. */
export function liftNestedBlocks(tr: Transaction, types: BlockLiftTypes): boolean {
  const selectedRange = nestedBlockRange(tr, types)
  if (!selectedRange) return false

  const range = liftedRangeKeepsSiblings(selectedRange)
    ? moveFollowingSiblingsUnderLastBlock(tr, selectedRange, types)
    : selectedRange
  const target = liftTarget(range)
  if (target === null) return false

  tr.lift(range, target)
  joinLiftedBlockWithNextSibling(tr, selectedRange.end)
  tr.scrollIntoView()
  return true
}

/** Shift+Tab: move the selected nested blocks up one level. */
export function unnestBlockKeepingChildren(editor: BlockLiftEditor): void {
  const types = liftTypes(editor)
  if (editor.transact((tr) => liftNestedBlocks(tr, types))) return
  editor.unnestBlock()
}

function cursorAtParagraphStart({ selection }: SelectionSource): boolean {
  const { $from } = selection
  return $from.parentOffset === 0 && $from.parent.type.name === 'paragraph'
}

/**
 * Backspace at the start of a nested paragraph lifts it in BlockNote's keymap.
 * Take over only in the shape BlockNote cannot lift; leave every other case to it.
 */
export function liftNestedParagraphOnBackspace(editor: BlockLiftEditor): boolean {
  const types = liftTypes(editor)
  return editor.transact((tr) => (
    cursorAtParagraphStart(tr)
    && nestedLiftNeedsChildGroupMerge(tr, types)
    && liftNestedBlocks(tr, types)
  ))
}

export const createRichEditorSafeBlockLiftExtension = createExtension(({ editor }) => ({
  key: 'richEditorSafeBlockLift',
  keyboardShortcuts: {
    Backspace: () => liftNestedParagraphOnBackspace(editor as unknown as BlockLiftEditor),
  },
}) as const)
