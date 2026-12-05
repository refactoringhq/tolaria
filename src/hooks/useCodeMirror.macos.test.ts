import { act, renderHook } from '@testing-library/react'
import type { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import { useCodeMirror, type CodeMirrorCallbacks } from './useCodeMirror'

const callbacks: CodeMirrorCallbacks = {
  onDocChange: () => {},
  onCursorActivity: () => {},
  onSave: () => {},
  onEscape: () => false,
}

describe('raw editor keys on macOS', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    mockMacosPlatform()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
    vi.restoreAllMocks()
  })

  function renderEditor(content: string, anchor: number, head = anchor): EditorView {
    const { result } = renderHook(() => useCodeMirror({ current: container }, content, callbacks, '/vault/note.md'))
    const view = result.current.current
    if (!view) throw new Error('CodeMirror did not mount')
    act(() => view.dispatch({ selection: { anchor, head } }))
    return view
  }

  function press(view: EditorView, key: string, modifiers: KeyboardEventInit): void {
    act(() => {
      view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers }))
    })
  }

  function selectedText(view: EditorView): string {
    const { from, to } = view.state.selection.main
    return view.state.sliceDoc(from, to)
  }

  it('moves by paragraph with Option+arrow without moving lines', () => {
    const view = renderEditor('one\ntwo\nthree', 5)

    press(view, 'ArrowDown', { altKey: true })
    expect(view.state.selection.main.head).toBe(7)
    press(view, 'ArrowDown', { altKey: true })
    expect(view.state.selection.main.head).toBe(13)
    press(view, 'ArrowUp', { altKey: true })
    expect(view.state.selection.main.head).toBe(8)
    press(view, 'ArrowUp', { altKey: true })
    expect(view.state.selection.main.head).toBe(4)
    expect(view.state.doc.toString()).toBe('one\ntwo\nthree')
  })

  it('selects by paragraph with Option+Shift+arrow without duplicating lines', () => {
    const view = renderEditor('one\ntwo', 4)

    press(view, 'ArrowDown', { altKey: true, shiftKey: true })

    expect(selectedText(view)).toBe('two')
    expect(view.state.doc.toString()).toBe('one\ntwo')
  })

  it('moves lines with Control+Cmd+arrow', () => {
    const view = renderEditor('one\ntwo', 0)

    press(view, 'ArrowDown', { ctrlKey: true, metaKey: true })

    expect(view.state.doc.toString()).toBe('two\none')
  })

  it.each([
    ['b', '**word**'],
    ['i', '*word*'],
  ])('toggles Markdown emphasis with Cmd+%s', (key, formatted) => {
    const view = renderEditor('word', 0, 4)

    press(view, key, { metaKey: true })
    expect(view.state.doc.toString()).toBe(formatted)
    expect(selectedText(view)).toBe('word')

    press(view, key, { metaKey: true })
    expect(view.state.doc.toString()).toBe('word')
  })

  it('combines bold and italic', () => {
    const view = renderEditor('**word**', 0, 8)

    press(view, 'i', { metaKey: true })
    expect(view.state.doc.toString()).toBe('***word***')

    press(view, 'b', { metaKey: true })
    expect(view.state.doc.toString()).toBe('*word*')
  })

  it('does nothing for Cmd+U', () => {
    const view = renderEditor('word', 0)
    act(() => view.dispatch({ selection: { anchor: 3 } }))

    press(view, 'u', { metaKey: true })

    expect(view.state.selection.main.head).toBe(3)
    expect(view.state.doc.toString()).toBe('word')
  })
})
