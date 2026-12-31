import { createWeakKeyMap, type CollapsedSectionRenderState } from './tolariaCollapsedSectionsModel'
import { COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE } from './tolariaCollapsedSectionsDecorations'

// 'decorated': the editor marks hidden blocks itself, so one rule hides them all (TOL-689).
// 'selectors': an editor without the collapsed-sections plugin gets one selector per block.
export type CollapsedSectionHiddenBlocks = 'decorated' | 'selectors'

const collapsedSectionStyleElements = createWeakKeyMap<HTMLElement, HTMLStyleElement>()
let collapsedSectionScopeSequence = 0


// Control characters (newlines, form feed, NUL) would end or break a CSS string, so they
// become hex escapes; the trailing space ends each escape.
function cssStringCharacter(character: string) {
  const code = character.charCodeAt(0)
  if (code < 0x20 || code === 0x7f) return `\\${code.toString(16)} `
  if (character === '\\' || character === '"') return `\\${character}`
  return character
}

function cssString(value: string) {
  return `"${Array.from(value, cssStringCharacter).join('')}"`
}

export function collapsedSectionContainer(editorElement: HTMLElement) {
  const container = editorElement.closest('.editor__blocknote-container')
  return container instanceof HTMLElement ? container : undefined
}

function collapsedSectionStyleScope(editorElement: HTMLElement) {
  const container = collapsedSectionContainer(editorElement)
  if (!container) return ''

  container.dataset.tolariaCollapseScope ??= String(++collapsedSectionScopeSequence)
  return `[data-tolaria-collapse-scope=${cssString(container.dataset.tolariaCollapseScope)}]`
}

function collapsedSectionStyleElement(editorElement: HTMLElement) {
  const existingStyle = collapsedSectionStyleElements.get(editorElement)
  if (existingStyle) return existingStyle

  const styleElement = editorElement.ownerDocument.createElement('style')
  styleElement.setAttribute('data-tolaria-collapsed-sections', 'true')
  editorElement.ownerDocument.head.appendChild(styleElement)
  collapsedSectionStyleElements.set(editorElement, styleElement)
  return styleElement
}

function blockOuterSelectorsForStyle(
  editorElement: HTMLElement,
  blockId: string,
  scope = collapsedSectionStyleScope(editorElement),
) {
  const prefix = scope ? `${scope} ` : ''
  const id = cssString(blockId)
  return [
    `${prefix}.bn-block-outer[data-id=${id}]`,
    `${prefix}[data-node-type="blockOuter"][data-id=${id}]`,
  ]
}

function headingDotsSelectorsForStyle(
  editorElement: HTMLElement,
  blockId: string,
  scope = collapsedSectionStyleScope(editorElement),
) {
  return blockOuterSelectorsForStyle(editorElement, blockId, scope)
    .map((selector) => (
      `${selector} .bn-block-content .bn-inline-content::after`
    ))
}

function headingDotsCssDeclarations() {
  return [
    'content: "...";',
    'display: inline-flex;',
    'align-items: center;',
    'justify-content: center;',
    'min-width: 34px;',
    'height: 24px;',
    'margin-inline-start: 10px;',
    'padding: 0 8px;',
    'border-radius: 8px;',
    'background: var(--state-hover);',
    'color: var(--text-muted);',
    'transition: background-color 120ms ease, color 120ms ease;',
    'font-size: 0.5em;',
    'font-weight: 700;',
    'line-height: 1;',
    'vertical-align: middle;',
    'cursor: pointer;',
    'pointer-events: auto;',
  ].join('\n')
}

function headingDotsHoverCssDeclarations() {
  return [
    'background: var(--state-hover-strong);',
    'color: var(--text-secondary);',
  ].join('\n')
}

function hiddenBlockSelectors(
  editorElement: HTMLElement,
  renderState: CollapsedSectionRenderState,
  hiddenBlocks: CollapsedSectionHiddenBlocks,
) {
  if (renderState.hiddenBlockIds.size === 0) return []
  if (hiddenBlocks === 'decorated') return [`.bn-block-outer[${COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE}]`]

  return Array.from(renderState.hiddenBlockIds)
    .flatMap((blockId) => blockOuterSelectorsForStyle(editorElement, blockId))
}

function collapsedSectionStyleText(
  editorElement: HTMLElement,
  renderState: CollapsedSectionRenderState,
  hiddenBlocks: CollapsedSectionHiddenBlocks,
) {
  const hiddenSelectors = hiddenBlockSelectors(editorElement, renderState, hiddenBlocks)
  const collapsedHeadingSelectors = Array.from(renderState.collapsedHeadingIds)
    .flatMap((blockId) => headingDotsSelectorsForStyle(editorElement, blockId))
  const collapsedHeadingHoverSelectors = collapsedHeadingHoverRuleSelectors(editorElement, renderState)

  const rules: string[] = []
  if (hiddenSelectors.length > 0) {
    rules.push(`${hiddenSelectors.join(',\n')} {\ndisplay: none !important;\n}`)
  }
  if (collapsedHeadingSelectors.length > 0) {
    rules.push(`${collapsedHeadingSelectors.join(',\n')} {\n${headingDotsCssDeclarations()}\n}`)
  }
  if (collapsedHeadingHoverSelectors.length > 0) {
    rules.push(`${collapsedHeadingHoverSelectors.join(',\n')} {\n${headingDotsHoverCssDeclarations()}\n}`)
  }

  return rules.join('\n\n')
}

function collapsedHeadingHoverRuleSelectors(
  editorElement: HTMLElement,
  renderState: CollapsedSectionRenderState,
) {
  const scope = collapsedSectionStyleScope(editorElement)
  if (!scope) return []

  return Array.from(renderState.collapsedHeadingIds)
    .flatMap((blockId) => headingDotsSelectorsForStyle(
      editorElement,
      blockId,
      `${scope}[data-tolaria-collapse-hover-id=${cssString(blockId)}]`,
    ))
}

export function syncCollapsedSectionStyle(
  editorElement: HTMLElement,
  renderState: CollapsedSectionRenderState,
  hiddenBlocks: CollapsedSectionHiddenBlocks = 'selectors',
) {
  const styleElement = collapsedSectionStyleElement(editorElement)
  const styleText = collapsedSectionStyleText(editorElement, renderState, hiddenBlocks)
  if (styleElement.textContent !== styleText) styleElement.textContent = styleText
}

export function removeCollapsedSectionStyle(editorElement: HTMLElement) {
  collapsedSectionStyleElements.get(editorElement)?.remove()
  collapsedSectionStyleElements.delete(editorElement)
}
