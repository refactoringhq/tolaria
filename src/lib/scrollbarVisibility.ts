const ALWAYS_SHOW_SCROLLBARS_ATTRIBUTE = 'data-always-show-scrollbars'

export function isAlwaysShowScrollbarsEnabled(value: boolean | null | undefined): boolean {
  return value === true
}

export function applyScrollbarVisibility(documentObject: Document, alwaysShow: boolean): void {
  const root = documentObject.documentElement
  if (alwaysShow) {
    root.setAttribute(ALWAYS_SHOW_SCROLLBARS_ATTRIBUTE, 'true')
    return
  }
  root.removeAttribute(ALWAYS_SHOW_SCROLLBARS_ATTRIBUTE)
}
