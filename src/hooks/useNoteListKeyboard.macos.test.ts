import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import { makeEntry } from '../test-utils/noteListTestUtils'
import { useNoteListKeyboard } from './useNoteListKeyboard'

const items = ['/a.md', '/b.md', '/c.md'].map((path) => makeEntry({ path, filename: path.slice(1), title: path }))

function renderNoteList() {
  const onOpen = vi.fn()
  const onExtendSelection = vi.fn()
  const { result } = renderHook(() => useNoteListKeyboard({
    items,
    selectedNotePath: '/a.md',
    onOpen,
    onExtendSelection,
    enabled: true,
  }))
  const container = document.createElement('div')
  container.tabIndex = 0
  document.body.appendChild(container)
  result.current.containerRef.current = container
  return { container, onExtendSelection, onOpen, result }
}

function pressArrowDown(target: EventTarget, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey, bubbles: true, cancelable: true })
  act(() => { target.dispatchEvent(event) })
  return event
}

describe('useNoteListKeyboard on macOS', () => {
  beforeEach(() => mockMacosPlatform())

  afterEach(() => {
    document.body.replaceChildren()
    vi.restoreAllMocks()
  })

  it('ignores arrows while something else has focus', () => {
    const { result } = renderNoteList()

    expect(pressArrowDown(document.body).defaultPrevented).toBe(false)
    expect(result.current.highlightedPath).toBeNull()
  })

  it('moves through the notes while the list has focus', () => {
    const { container, result } = renderNoteList()
    container.focus()

    expect(pressArrowDown(container).defaultPrevented).toBe(true)
    expect(result.current.highlightedPath).toBe('/b.md')
  })

  it('extends the selection with Shift+arrow without opening notes', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0)
      return 1
    })
    const { container, onExtendSelection, onOpen } = renderNoteList()
    container.focus()

    pressArrowDown(container, true)

    expect(onExtendSelection).toHaveBeenCalledWith(items[0], items[1])
    expect(onOpen).not.toHaveBeenCalled()
  })
})
