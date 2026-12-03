// Spreadsheet grids and whiteboard canvases edit their own content, so app and
// note-list shortcuts leave their editing keys to them (TOL-495).
const EDITING_SURFACE_SELECTOR = '[data-testid="sheet-editor"], .tldraw-whiteboard'

function focusedElement(): Element | null {
  return document.activeElement
}

export function isEditingSurfaceFocused(): boolean {
  return Boolean(focusedElement()?.closest(EDITING_SURFACE_SELECTOR))
}
