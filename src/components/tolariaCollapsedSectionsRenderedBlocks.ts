import {
  BLOCK_OUTER_SELECTOR,
  renderedSectionBlockElements,
} from './tolariaBlockNoteDom'
import {
  collapsedSectionRenderStateFromItems,
  isListItemBlockType,
  isValidHeadingLevel,
  type CollapsedSectionItem,
  type CollapsedSectionRenderState,
} from './tolariaCollapsedSectionsModel'


const HEADING_TAG_LEVELS = new Map([
  ['h1', 1],
  ['h2', 2],
  ['h3', 3],
  ['h4', 4],
  ['h5', 5],
  ['h6', 6],
])

export function renderedBlockElementById(editorElement: HTMLElement, blockId: string): HTMLElement | undefined {
  return renderedSectionBlockElements(editorElement)
    .find((element) => element.dataset.id === blockId)
}

export function headingLevelFromRenderedBlock(element: HTMLElement): number | null {
  const headingContent = renderedHeadingContent(element)
  if (!headingContent) return null

  return headingDataLevel(headingContent) ?? headingTagLevel(headingContent) ?? 1
}

export function renderedHeadingContent(element: HTMLElement) {
  const headingContent = element.querySelector('[data-content-type="heading"]')
  return headingContent instanceof HTMLElement ? headingContent : undefined
}

export function headingDataLevel(headingContent: HTMLElement): number | undefined {
  const dataLevel = headingContent.dataset.level
  const parsedDataLevel = dataLevel ? Number.parseInt(dataLevel, 10) : Number.NaN
  return isValidHeadingLevel(parsedDataLevel) ? parsedDataLevel : undefined
}

export function headingTagLevel(headingContent: HTMLElement): number | undefined {
  const headingElement = headingContent.querySelector('h1, h2, h3, h4, h5, h6')
  return HEADING_TAG_LEVELS.get(headingElement?.tagName.toLowerCase() ?? '')
}

export function isRenderedListItemBlock(element: HTMLElement) {
  const contentType = element.querySelector('.bn-block-content')?.getAttribute('data-content-type')
  return isListItemBlockType(contentType)
}

export function renderedChildBlockElements(element: HTMLElement) {
  const blockId = element.dataset.id
  if (!blockId) return []

  return Array.from(element.querySelectorAll(BLOCK_OUTER_SELECTOR))
    .filter((child): child is HTMLElement => (
      child instanceof HTMLElement && child.dataset.id !== blockId
    ))
}

export function renderedListItemHasChildren(element: HTMLElement) {
  return isRenderedListItemBlock(element) && renderedChildBlockElements(element).length > 0
}

export function collapsedSectionItemFromElement(element: HTMLElement): CollapsedSectionItem {
  return {
    blockId: element.dataset.id,
    descendantBlockIds: renderedListItemHasChildren(element)
      ? renderedChildBlockElements(element).flatMap((child) => child.dataset.id ?? [])
      : [],
    headingLevel: headingLevelFromRenderedBlock(element),
  }
}

export function collapsedSectionRenderStateFromElements(
  elements: readonly HTMLElement[],
  collapsedHeadingIds: ReadonlySet<string>,
  visibleBlockIds: ReadonlySet<string>,
): CollapsedSectionRenderState {
  return collapsedSectionRenderStateFromItems(
    elements.map(collapsedSectionItemFromElement),
    collapsedHeadingIds,
    visibleBlockIds,
  )
}
