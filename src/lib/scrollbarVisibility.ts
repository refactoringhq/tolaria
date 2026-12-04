const ALWAYS_SHOW_SCROLLBARS_ATTRIBUTE = 'data-always-show-scrollbars'
const SCROLLING_OVERFLOW_VALUES = new Set(['auto', 'scroll'])

export function isAlwaysShowScrollbarsEnabled(value: boolean | null | undefined): boolean {
  return value === true
}

export function isScrollContainer(element: Element, view: Window): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false
  const style = view.getComputedStyle(element)
  return SCROLLING_OVERFLOW_VALUES.has(style.overflowY) || SCROLLING_OVERFLOW_VALUES.has(style.overflowX)
}

function restoreInlineStyle(element: HTMLElement, inlineStyle: string | null): void {
  if (inlineStyle === null) element.removeAttribute('style')
  else element.setAttribute('style', inlineStyle)
}

// WebKit keeps a scrollbar's old look until its scroll container is rebuilt,
// so the containers switch to overflow: hidden for one layout pass.
export function rebuildScrollContainers(documentObject: Document, elements: readonly HTMLElement[]): void {
  if (elements.length === 0) return
  const containers = elements.map((element) => ({ element, inlineStyle: element.getAttribute('style') }))
  for (const { element } of containers) element.style.setProperty('overflow', 'hidden', 'important')
  documentObject.documentElement.getBoundingClientRect()
  for (const { element, inlineStyle } of containers) restoreInlineStyle(element, inlineStyle)
}

export function rebuildScrollbars(documentObject: Document): void {
  const view = documentObject.defaultView
  if (!view) return
  const containers = Array.from(documentObject.querySelectorAll('*'))
    .filter((element) => isScrollContainer(element, view))
  rebuildScrollContainers(documentObject, containers)
}

/** Returns whether the document changed (and its scrollbars were rebuilt). */
export function applyScrollbarVisibility(documentObject: Document, alwaysShow: boolean): boolean {
  const root = documentObject.documentElement
  if (root.hasAttribute(ALWAYS_SHOW_SCROLLBARS_ATTRIBUTE) === alwaysShow) return false
  if (alwaysShow) root.setAttribute(ALWAYS_SHOW_SCROLLBARS_ATTRIBUTE, 'true')
  else root.removeAttribute(ALWAYS_SHOW_SCROLLBARS_ATTRIBUTE)
  rebuildScrollbars(documentObject)
  return true
}
