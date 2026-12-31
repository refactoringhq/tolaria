import { createExtension } from '@blocknote/core'
import type { Node as ProsemirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

// TOL-689: blocks inside a folded section carry this attribute, hidden by one rule of the
// collapsed-sections stylesheet. One selector per hidden block made every restyle of the note
// match each block against all of them: about 2 s per key in a 2,500-block note on WebKitGTK.
export const COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE = 'data-tolaria-collapsed-hidden'

type CollapsedHiddenBlocksState = {
  decorations: DecorationSet
  hiddenBlockIds: ReadonlySet<string>
}

type CollapsedSectionsView = Pick<EditorView, 'dispatch' | 'state'> & { isDestroyed?: boolean }

const collapsedSectionsPluginKey = new PluginKey<CollapsedHiddenBlocksState>('tolariaCollapsedSections')
const EMPTY_STATE: CollapsedHiddenBlocksState = { decorations: DecorationSet.empty, hiddenBlockIds: new Set() }

function hiddenBlockId(node: ProsemirrorNode, hiddenBlockIds: ReadonlySet<string>) {
  const id = (node.attrs as Record<string, unknown>).id
  return node.type.isInGroup('bnBlock') && typeof id === 'string' && hiddenBlockIds.has(id)
}

function hiddenBlockDecorations(doc: ProsemirrorNode, hiddenBlockIds: ReadonlySet<string>) {
  if (hiddenBlockIds.size === 0) return DecorationSet.empty

  const decorations: Decoration[] = []
  doc.descendants((node, position) => {
    if (hiddenBlockId(node, hiddenBlockIds)) {
      decorations.push(Decoration.node(position, position + node.nodeSize, { [COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE]: '' }))
    }
    return !node.isTextblock
  })
  return DecorationSet.create(doc, decorations)
}

function nextCollapsedHiddenBlocksState(transaction: Transaction, previous: CollapsedHiddenBlocksState) {
  const hiddenBlockIds = transaction.getMeta(collapsedSectionsPluginKey) as ReadonlySet<string> | undefined
  if (hiddenBlockIds) return { decorations: hiddenBlockDecorations(transaction.doc, hiddenBlockIds), hiddenBlockIds }
  if (!transaction.docChanged) return previous

  return { ...previous, decorations: previous.decorations.map(transaction.mapping, transaction.doc) }
}

function sameBlockIds(left: ReadonlySet<string>, right: ReadonlySet<string>) {
  return left.size === right.size && [...left].every((blockId) => right.has(blockId))
}

function collapsedHiddenBlocksState(state: EditorState) {
  return collapsedSectionsPluginKey.getState(state)
}

/**
 * Hides the given blocks through decorations. Returns false when the editor has no
 * collapsed-sections plugin, so the caller hides them another way.
 */
export function syncCollapsedHiddenBlocks(view: CollapsedSectionsView | null | undefined, hiddenBlockIds: ReadonlySet<string>) {
  if (!view || view.isDestroyed) return false

  const current = collapsedHiddenBlocksState(view.state)
  if (!current) return false
  if (sameBlockIds(current.hiddenBlockIds, hiddenBlockIds)) return true

  view.dispatch(view.state.tr
    .setMeta(collapsedSectionsPluginKey, new Set(hiddenBlockIds))
    .setMeta('addToHistory', false))
  return true
}

export const createTolariaCollapsedSectionsExtension = createExtension(() => ({
  key: 'tolariaCollapsedSections',
  prosemirrorPlugins: [
    new Plugin<CollapsedHiddenBlocksState>({
      key: collapsedSectionsPluginKey,
      props: {
        decorations: (state) => collapsedHiddenBlocksState(state)?.decorations ?? DecorationSet.empty,
      },
      state: {
        init: () => EMPTY_STATE,
        apply: nextCollapsedHiddenBlocksState,
      },
    }),
  ],
}))
