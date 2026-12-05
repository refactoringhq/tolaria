import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MultiSelectState } from '../../hooks/useMultiSelect'
import { mockMacosPlatform } from '../../test/macosPlatform'
import { useMultiSelectKeyboard } from './useMultiSelectKeyboard'

function appendFocusable(testId: string): HTMLDivElement {
  const element = document.createElement('div')
  element.dataset.testid = testId
  element.tabIndex = 0
  document.body.appendChild(element)
  return element
}

function renderMultiSelectKeyboard(onBulkOrganize?: () => void) {
  const noteList = appendFocusable('note-list-container')
  const multiSelect: MultiSelectState = {
    selectedPaths: new Set(),
    isMultiSelecting: onBulkOrganize !== undefined,
    toggle: vi.fn(),
    toggleWithActive: vi.fn(),
    selectRange: vi.fn(),
    extendRange: vi.fn(),
    clear: vi.fn(),
    setAnchor: vi.fn(),
    selectAll: vi.fn(),
  }
  const options = {
    containerRef: { current: noteList },
    enableActionShortcuts: true,
    isEntityView: false,
    multiSelect,
    onBulkOrganize,
  }
  renderHook(() => useMultiSelectKeyboard(options))
  return { multiSelect, noteList }
}

function pressCommandA(target: HTMLElement): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

describe('useMultiSelectKeyboard select all on macOS', () => {
  afterEach(() => {
    document.body.replaceChildren()
    vi.restoreAllMocks()
  })

  it('selects all notes when the note list has focus', () => {
    mockMacosPlatform()
    const { multiSelect, noteList } = renderMultiSelectKeyboard()
    noteList.focus()

    const event = pressCommandA(noteList)

    expect(multiSelect.selectAll).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(true)
  })

  it('leaves Cmd+A to a focused sheet', () => {
    mockMacosPlatform()
    const { multiSelect } = renderMultiSelectKeyboard()
    const sheet = appendFocusable('sheet-editor')
    sheet.focus()

    const event = pressCommandA(sheet)

    expect(multiSelect.selectAll).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('useMultiSelectKeyboard organize', () => {
  afterEach(() => vi.restoreAllMocks())

  it('organizes with Control+Cmd+E on macOS and leaves Cmd+E alone', () => {
    mockMacosPlatform()
    const onBulkOrganize = vi.fn()
    renderMultiSelectKeyboard(onBulkOrganize)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', metaKey: true }))
    expect(onBulkOrganize).not.toHaveBeenCalled()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, metaKey: true }))
    expect(onBulkOrganize).toHaveBeenCalledOnce()
  })
})
