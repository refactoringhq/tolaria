import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleAppKeyboardEvent, type KeyboardActions } from './appKeyboardShortcuts'

function deleteNoteActions(): KeyboardActions {
  return {
    activeTabPathRef: { current: '/vault/budget.md' },
    onDeleteNote: vi.fn(),
  } as unknown as KeyboardActions
}

function commandBackspaceEvent(): KeyboardEvent {
  return new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    code: 'Backspace',
    ctrlKey: true,
    key: 'Backspace',
    metaKey: true,
  })
}

function focusInside(surface: HTMLElement): void {
  const grid = document.createElement('div')
  grid.tabIndex = 0
  surface.appendChild(grid)
  document.body.appendChild(surface)
  grid.focus()
}

function sheetEditor(): HTMLElement {
  const sheet = document.createElement('div')
  sheet.dataset.testid = 'sheet-editor'
  return sheet
}

function whiteboard(): HTMLElement {
  const board = document.createElement('div')
  board.className = 'tldraw-whiteboard'
  return board
}

describe('app keyboard delete-note ownership (TOL-495)', () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  it.each([
    ['spreadsheet', sheetEditor],
    ['whiteboard', whiteboard],
  ])('lets a focused %s keep Cmd+Backspace instead of offering to delete the note', (_name, surface) => {
    focusInside(surface())
    const actions = deleteNoteActions()

    handleAppKeyboardEvent(actions, commandBackspaceEvent())

    expect(actions.onDeleteNote).not.toHaveBeenCalled()
  })

  it('keeps Cmd+Backspace as the delete-note shortcut outside editing surfaces', () => {
    focusInside(document.createElement('div'))
    const actions = deleteNoteActions()

    handleAppKeyboardEvent(actions, commandBackspaceEvent())

    expect(actions.onDeleteNote).toHaveBeenCalledWith('/vault/budget.md')
  })
})
