import {
  BLOCK_OUTER_SELECTOR,
  renderedSectionBlockElements,
} from './tolariaBlockNoteDom'
import type { CollapsedHeadingStore } from './tolariaCollapsedSectionsModel'


export type CollapsedHeadingDotsHit = {
  blockId: string
  inlineContent: HTMLElement
}

function parseCssPixelLength(value: string) {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function lastInlineContentRect(inlineContent: HTMLElement): DOMRect | undefined {
  const ownerDocument = inlineContent.ownerDocument
  const range = ownerDocument.createRange()
  range.selectNodeContents(inlineContent)
  const rect = Array.from(range.getClientRects())
    .filter((candidate) => candidate.width > 0 && candidate.height > 0)
    .at(-1)
  range.detach()

  return rect
}

function isCollapsedHeadingDotsHit(inlineContent: HTMLElement, clientX: number, clientY: number) {
  const ownerWindow = inlineContent.ownerDocument.defaultView
  if (!ownerWindow) return false

  const textRect = lastInlineContentRect(inlineContent)
  if (!textRect) return false

  const contentRect = inlineContent.getBoundingClientRect()
  const afterStyle = ownerWindow.getComputedStyle(inlineContent, '::after')
  const marginStart = parseCssPixelLength(afterStyle.getPropertyValue('margin-inline-start'))
  const dotsWidth = Math.max(
    parseCssPixelLength(afterStyle.width),
    parseCssPixelLength(afterStyle.minWidth),
  ) + parseCssPixelLength(afterStyle.paddingLeft) + parseCssPixelLength(afterStyle.paddingRight)
  const verticalSlop = 4
  const isRtl = ownerWindow.getComputedStyle(inlineContent).direction === 'rtl'
  const dotsStart = isRtl ? textRect.left - marginStart - dotsWidth : textRect.right + marginStart
  const dotsEnd = isRtl ? textRect.left - marginStart : dotsStart + dotsWidth

  return clientX >= dotsStart
    && clientX <= dotsEnd
    && clientY >= Math.min(textRect.top, contentRect.top) - verticalSlop
    && clientY <= Math.max(textRect.bottom, contentRect.bottom) + verticalSlop
}

function collapsedHeadingDotsHitAtPoint(
  editorElement: HTMLElement,
  store: CollapsedHeadingStore,
  clientX: number,
  clientY: number,
) {
  for (const blockElement of renderedSectionBlockElements(editorElement)) {
    const blockId = blockElement.dataset.id
    if (!blockId || !store.collapsedHeadingIds.has(blockId)) continue

    const inlineContent = blockElement.querySelector('.bn-block-content .bn-inline-content')
    if (!(inlineContent instanceof HTMLElement)) continue
    if (isCollapsedHeadingDotsHit(inlineContent, clientX, clientY)) return { blockId, inlineContent }
  }

  return undefined
}

export function collapsedHeadingDotsHitFromEvent(
  editorElement: HTMLElement,
  store: CollapsedHeadingStore,
  event: MouseEvent,
) {
  return collapsedHeadingDotsHitAtPoint(editorElement, store, event.clientX, event.clientY)
    ?? collapsedHeadingDotsHitFromTarget(editorElement, store, event)
}

function collapsedHeadingDotsHitFromTarget(
  editorElement: HTMLElement,
  store: CollapsedHeadingStore,
  event: MouseEvent,
) {
  const inlineContent = inlineContentFromEventTarget(editorElement, event.target)
  if (!inlineContent) return undefined

  const blockElement = collapsedBlockElementForInlineContent(editorElement, inlineContent)
  if (!blockElement) return undefined

  const blockId = blockElement.dataset.id
  if (!blockId || !store.collapsedHeadingIds.has(blockId)) return undefined
  if (!isCollapsedHeadingDotsHit(inlineContent, event.clientX, event.clientY)) return undefined

  return { blockId, inlineContent }
}

function inlineContentFromEventTarget(editorElement: HTMLElement, target: EventTarget | null) {
  if (!(target instanceof Element)) return undefined

  const inlineContent = target.closest('.bn-inline-content')
  return inlineContent instanceof HTMLElement && editorElement.contains(inlineContent)
    ? inlineContent
    : undefined
}

function collapsedBlockElementForInlineContent(
  editorElement: HTMLElement,
  inlineContent: HTMLElement,
) {
  const blockElement = inlineContent.closest(BLOCK_OUTER_SELECTOR)
  return blockElement instanceof HTMLElement && editorElement.contains(blockElement)
    ? blockElement
    : undefined
}

export function collapsedHeadingIdFromDotsEvent(
  editorElement: HTMLElement,
  store: CollapsedHeadingStore,
  event: MouseEvent,
) {
  return collapsedHeadingDotsHitFromEvent(editorElement, store, event)?.blockId
}

