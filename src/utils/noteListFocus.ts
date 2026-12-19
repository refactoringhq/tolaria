/** The note list with its header and search field. */
const NOTE_LIST_PANEL_SELECTOR = '[data-collection-layout]'

export function isNoteListPanelFocused(): boolean {
  return document.activeElement?.closest(NOTE_LIST_PANEL_SELECTOR) != null
}
