import type { TolariaBlockNoteEditor } from './tolariaBlockNoteDom'

export type CollapsibleBlock = {
  children?: CollapsibleBlock[]
  id?: unknown
  props?: Record<string, unknown>
  type?: unknown
}

export type CollapsedHeadingStore = {
  collapsedHeadingIds: Set<string>
  emit: () => void
  getSnapshot: () => number
  listeners: Set<() => void>
  visibleBlockIds: Set<string>
  subscribe: (listener: () => void) => () => void
  version: number
}
export type CollapsedSectionRenderState = {
  collapsedHeadingIds: Set<string>
  hiddenBlockIds: Set<string>
}
export type CollapsedSectionItem = {
  blockId?: string
  descendantBlockIds: readonly string[]
  headingLevel: number | null
}
export const COLLAPSIBLE_LIST_ITEM_TYPES = new Set(['bulletListItem', 'numberedListItem', 'checkListItem'])
export const headingCollapseStores = new WeakMap<TolariaBlockNoteEditor, CollapsedHeadingStore>()

export function createWeakKeyMap<Key extends object, Value>(): WeakMap<Key, Value> {
  return new WeakMap<Key, Value>()
}

export function createCollapsedHeadingStore(): CollapsedHeadingStore {
  const store: CollapsedHeadingStore = {
    collapsedHeadingIds: new Set(),
    emit: () => {
      store.version += 1
      store.listeners.forEach((listener) => {
        listener()
      })
    },
    getSnapshot: () => store.version,
    listeners: new Set(),
    visibleBlockIds: new Set(),
    subscribe: (listener) => {
      store.listeners.add(listener)
      return () => store.listeners.delete(listener)
    },
    version: 0,
  }

  return store
}

export function collapsedHeadingStore(editor: TolariaBlockNoteEditor) {
  let store = headingCollapseStores.get(editor)
  if (!store) {
    store = createCollapsedHeadingStore()
    headingCollapseStores.set(editor, store)
  }

  return store
}

export function blockHeadingLevel(block: CollapsibleBlock | undefined): number | null {
  if (block?.type !== 'heading') return null

  return normalizedHeadingLevel(block.props?.level)
}

export function isCollapsedHeadingBlock(block: CollapsibleBlock, level: number | null, collapsedIds: ReadonlySet<string>) {
  if (level === null || typeof block.id !== 'string') return false
  return collapsedIds.has(block.id)
}

export function collapsedSectionOwnerIndex(items: readonly { block: CollapsibleBlock; level: number | null }[],
  headingId: string, collapsedIds: ReadonlySet<string>) {
  if (!collapsedIds.has(headingId)) return -1
  let activeLevel: number | null = null
  let ownerIndex = -1
  for (const [index, { block, level }] of items.entries()) {
    activeLevel = openCollapsedSectionLevel(activeLevel, level)
    if (activeLevel === null && isCollapsedHeadingBlock(block, level, collapsedIds)) {
      ownerIndex = index
      activeLevel = level
    }
    if (block.id === headingId) return ownerIndex
  }
  return ownerIndex
}

export function collapsedSectionLastBlock(items: readonly { block: CollapsibleBlock; level: number | null }[],
  ownerIndex: number, ownerLevel: number) {
  let endBlock = items.at(ownerIndex)?.block
  for (const item of items.slice(ownerIndex + 1)) {
    if (isClosingHeading(item.level, ownerLevel)) break
    endBlock = item.block
  }
  return endBlock
}

export function topLevelBlockContaining(blocks: readonly CollapsibleBlock[], target: CollapsibleBlock) {
  return blocks.find((block) => block === target || flattenBlocks(block.children ?? []).includes(target)) ?? null
}

export function collapsedSectionEndBlock(editor: TolariaBlockNoteEditor, headingId: string): CollapsibleBlock | null {
  const blocks = editor.document as readonly CollapsibleBlock[]
  const collapsedIds = collapsedHeadingStore(editor).collapsedHeadingIds
  const items = flattenBlocks(blocks).map((block) => ({ block, level: blockHeadingLevel(block) }))
  const ownerIndex = collapsedSectionOwnerIndex(items, headingId, collapsedIds)
  const owner = items.at(ownerIndex)
  const endBlock = owner?.level ? collapsedSectionLastBlock(items, ownerIndex, owner.level) : null
  return endBlock ? topLevelBlockContaining(blocks, endBlock) : null
}

export function normalizedHeadingLevel(rawLevel: unknown): number | null {
  const level = headingLevelValue(rawLevel)
  return isValidHeadingLevel(level) ? level : null
}

export function headingLevelValue(rawLevel: unknown) {
  if (typeof rawLevel === 'number') return rawLevel
  if (typeof rawLevel === 'string') return Number.parseInt(rawLevel, 10)
  return 1
}

export function isListItemBlockType(type: unknown) {
  return typeof type === 'string' && COLLAPSIBLE_LIST_ITEM_TYPES.has(type)
}

export function isCollapsibleListItemBlock(block: CollapsibleBlock | undefined) {
  return isListItemBlockType(block?.type)
    && Array.isArray(block?.children)
    && block.children.length > 0
}

export function isCollapsibleSectionBlock(block: CollapsibleBlock | undefined) {
  return blockHeadingLevel(block) !== null || isCollapsibleListItemBlock(block)
}

export function flattenBlocks(blocks: readonly CollapsibleBlock[], result: CollapsibleBlock[] = []) {
  for (const block of blocks) {
    result.push(block)
    if (Array.isArray(block.children)) flattenBlocks(block.children, result)
  }

  return result
}

export function descendantBlockIds(block: CollapsibleBlock, result: string[] = []) {
  if (!Array.isArray(block.children)) return result

  for (const child of block.children) {
    if (typeof child.id === 'string') result.push(child.id)
    descendantBlockIds(child, result)
  }

  return result
}

export function collapsedSectionItemFromBlock(block: CollapsibleBlock): CollapsedSectionItem {
  return {
    blockId: typeof block.id === 'string' ? block.id : undefined,
    descendantBlockIds: isCollapsibleListItemBlock(block) ? descendantBlockIds(block) : [],
    headingLevel: blockHeadingLevel(block),
  }
}

export function openCollapsedSectionLevel(
  activeCollapsedLevel: number | null,
  headingLevel: number | null,
) {
  if (activeCollapsedLevel === null) return null
  return isClosingHeading(headingLevel, activeCollapsedLevel) ? null : activeCollapsedLevel
}

export function hideBlockInsideCollapsedSection(
  state: CollapsedSectionRenderState,
  activeCollapsedLevel: number | null,
  blockId: string | undefined,
) {
  if (activeCollapsedLevel === null) return false
  if (blockId) state.hiddenBlockIds.add(blockId)
  return true
}

export function startCollapsedSection(
  state: CollapsedSectionRenderState,
  item: CollapsedSectionItem,
  collapsedHeadingIds: ReadonlySet<string>,
) {
  if (!item.blockId || !collapsedHeadingIds.has(item.blockId)) return null
  if (item.headingLevel === null && item.descendantBlockIds.length === 0) return null

  state.collapsedHeadingIds.add(item.blockId)
  item.descendantBlockIds.forEach((blockId) => {
    state.hiddenBlockIds.add(blockId)
  })
  return item.headingLevel
}

export function collapsedSectionRenderStateFromItems(
  items: readonly CollapsedSectionItem[],
  collapsedHeadingIds: ReadonlySet<string>,
  visibleBlockIds: ReadonlySet<string>,
): CollapsedSectionRenderState {
  const state = emptyCollapsedSectionRenderState()
  let activeCollapsedLevel: number | null = null

  for (const item of items) {
    activeCollapsedLevel = openCollapsedSectionLevel(activeCollapsedLevel, item.headingLevel)
    if (item.blockId && visibleBlockIds.has(item.blockId)) continue
    if (hideBlockInsideCollapsedSection(state, activeCollapsedLevel, item.blockId)) continue
    activeCollapsedLevel = startCollapsedSection(state, item, collapsedHeadingIds)
  }

  return state
}

export function collapsedSectionRenderState(
  blocks: readonly CollapsibleBlock[],
  collapsedHeadingIds: ReadonlySet<string>,
  visibleBlockIds: ReadonlySet<string>,
): CollapsedSectionRenderState {
  return collapsedSectionRenderStateFromItems(
    flattenBlocks(blocks).map(collapsedSectionItemFromBlock),
    collapsedHeadingIds,
    visibleBlockIds,
  )
}

export function isValidHeadingLevel(level: number) {
  return Number.isInteger(level) && level >= 1 && level <= 6
}

export function emptyCollapsedSectionRenderState(): CollapsedSectionRenderState {
  return {
    collapsedHeadingIds: new Set(),
    hiddenBlockIds: new Set(),
  }
}

export function isClosingHeading(headingLevel: number | null, activeCollapsedLevel: number) {
  return headingLevel !== null && headingLevel <= activeCollapsedLevel
}

export function mergeCollapsedSectionRenderStates(...states: CollapsedSectionRenderState[]): CollapsedSectionRenderState {
  const merged = emptyCollapsedSectionRenderState()

  for (const state of states) {
    state.collapsedHeadingIds.forEach((blockId) => {
      merged.collapsedHeadingIds.add(blockId)
    })
    state.hiddenBlockIds.forEach((blockId) => {
      merged.hiddenBlockIds.add(blockId)
    })
  }

  return merged
}
