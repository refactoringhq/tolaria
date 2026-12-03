import { describe, expect, it, vi, afterEach } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import type { MultiSelectState } from '../../hooks/useMultiSelect'
import { useMultiSelectKeyboard } from './useMultiSelectKeyboard'

function createMultiSelect(): MultiSelectState {
  return {
    selectedPaths: new Set<string>(),
    isMultiSelecting: false,
    toggle: vi.fn(),
    selectRange: vi.fn(),
    selectAll: vi.fn(),
    clear: vi.fn(),
    setAnchor: vi.fn(),
  } as unknown as MultiSelectState
}

function appendFocusable(testId: string): HTMLDivElement {
  const element = document.createElement('div')
  element.tabIndex = 0
  element.dataset.testid = testId
  document.body.appendChild(element)
  return element
}

function renderNoteListKeyboard() {
  const noteList = appendFocusable('note-list-container')
  const multiSelect = createMultiSelect()
  const options = { multiSelect, isEntityView: false, containerRef: { current: noteList } }
  renderHook(() => useMultiSelectKeyboard(options))
  return { multiSelect, noteList }
}

function pressSelectAll() {
  fireEvent.keyDown(document.activeElement ?? window, { key: 'a', ctrlKey: true })
}

describe('useMultiSelectKeyboard select all (TOL-495)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('leaves the note list selection alone when a spreadsheet grid has focus', () => {
    const { multiSelect } = renderNoteListKeyboard()
    appendFocusable('sheet-editor').focus()

    pressSelectAll()

    expect(multiSelect.selectAll).not.toHaveBeenCalled()
  })

  it('leaves the note list selection alone when a whiteboard canvas has focus', () => {
    const { multiSelect } = renderNoteListKeyboard()
    appendFocusable('tldraw-whiteboard').focus()

    pressSelectAll()

    expect(multiSelect.selectAll).not.toHaveBeenCalled()
  })

  it('selects every visible note when the note list has focus', () => {
    const { multiSelect, noteList } = renderNoteListKeyboard()
    noteList.focus()

    pressSelectAll()

    expect(multiSelect.selectAll).toHaveBeenCalledTimes(1)
  })
})

function renderBulkShortcuts() {
  const noteList = appendFocusable('note-list-container')
  const multiSelect = { ...createMultiSelect(), isMultiSelecting: true } as MultiSelectState
  const onBulkDelete = vi.fn()
  const onBulkOrganize = vi.fn()
  const options = {
    multiSelect,
    isEntityView: false,
    containerRef: { current: noteList },
    onBulkDelete,
    onBulkOrganize,
    enableActionShortcuts: true,
  }
  renderHook(() => useMultiSelectKeyboard(options))
  return { noteList, onBulkDelete, onBulkOrganize }
}

function pressBulkShortcuts() {
  const target = document.activeElement ?? window
  fireEvent.keyDown(target, { key: 'Backspace', ctrlKey: true })
  fireEvent.keyDown(target, { key: 'Delete', ctrlKey: true })
  fireEvent.keyDown(target, { key: 'e', ctrlKey: true })
}

describe('useMultiSelectKeyboard bulk shortcuts (TOL-495)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it.each(['sheet-editor', 'text-input'])('leaves bulk delete and organize alone while a %s has focus', (kind) => {
    const { onBulkDelete, onBulkOrganize } = renderBulkShortcuts()
    if (kind === 'text-input') {
      const input = document.createElement('input')
      document.body.appendChild(input)
      input.focus()
    } else {
      appendFocusable(kind).focus()
    }

    pressBulkShortcuts()

    expect(onBulkDelete).not.toHaveBeenCalled()
    expect(onBulkOrganize).not.toHaveBeenCalled()
  })

  it('runs bulk delete and organize from the focused note list', () => {
    const { noteList, onBulkDelete, onBulkOrganize } = renderBulkShortcuts()
    noteList.focus()

    pressBulkShortcuts()

    expect(onBulkDelete).toHaveBeenCalledTimes(2)
    expect(onBulkOrganize).toHaveBeenCalledTimes(1)
  })
})
