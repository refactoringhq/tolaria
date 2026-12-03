// Spreadsheet grids and whiteboard canvases edit their own content, so app and
// note-list shortcuts leave their editing keys to them (TOL-495).
const EDITING_SURFACE_SELECTOR = '[data-testid="sheet-editor"], .tldraw-whiteboard'

export function isEditingSurfaceFocused(): boolean {
  const active = document.activeElement
  return active instanceof HTMLElement && active.closest(EDITING_SURFACE_SELECTOR) !== null
}
