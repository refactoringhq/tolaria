import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import { resetAppCommandDispatchStateForTests } from './appCommandDispatcher'
import { handleAppKeyboardEvent, type KeyboardActions } from './appKeyboardShortcuts'

function makeActions() {
  return {
    activeTabPathRef: { current: '/vault/a.md' },
    onFindInNote: vi.fn(),
    onGoBack: vi.fn(),
    onGoForward: vi.fn(),
    onRedo: vi.fn(),
    onToggleFavorite: vi.fn(),
    onUndo: vi.fn(),
  }
}

function press(actions: ReturnType<typeof makeActions>, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, metaKey: true, ...init })
  handleAppKeyboardEvent(actions as unknown as KeyboardActions, event)
  return event
}

function focusSurface(className: string): void {
  const surface = document.createElement('div')
  surface.className = className
  const cell = document.createElement('div')
  cell.tabIndex = 0
  surface.appendChild(cell)
  document.body.appendChild(surface)
  cell.focus()
}

describe('app shortcuts on macOS', () => {
  beforeEach(() => mockMacosPlatform())

  afterEach(() => {
    document.body.replaceChildren()
    resetAppCommandDispatchStateForTests()
    vi.restoreAllMocks()
  })

  it('leaves undo and redo to a focused sheet', () => {
    const actions = makeActions()
    focusSurface('sheet-editor')

    const undo = press(actions, { key: 'z', code: 'KeyZ' })
    const redo = press(actions, { key: 'z', code: 'KeyZ', shiftKey: true })

    expect([undo.defaultPrevented, redo.defaultPrevented]).toEqual([false, false])
    expect(actions.onUndo).not.toHaveBeenCalled()
    expect(actions.onRedo).not.toHaveBeenCalled()
  })

  it('leaves Cmd+D to a focused whiteboard', () => {
    const actions = makeActions()
    focusSurface('tldraw-whiteboard')

    press(actions, { key: 'd', code: 'KeyD' })

    expect(actions.onToggleFavorite).not.toHaveBeenCalled()
  })

  it('undoes app actions when no surface owns undo', () => {
    const actions = makeActions()
    focusSurface('note-list')

    press(actions, { key: 'z', code: 'KeyZ' })

    expect(actions.onUndo).toHaveBeenCalledOnce()
  })

  it('goes back and forward with Cmd+[ and Cmd+], even while typing', () => {
    const actions = makeActions()
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()

    press(actions, { key: '[', code: 'BracketLeft' })
    press(actions, { key: ']', code: 'BracketRight' })

    expect(actions.onGoBack).toHaveBeenCalledOnce()
    expect(actions.onGoForward).toHaveBeenCalledOnce()
  })

  it('leaves Cmd+[ and Cmd+] to the raw editor, where they indent', () => {
    const actions = makeActions()
    focusSurface('cm-editor')

    const events = [press(actions, { key: '[', code: 'BracketLeft' }), press(actions, { key: ']', code: 'BracketRight' })]

    expect(events.some((event) => event.defaultPrevented)).toBe(false)
    expect(actions.onGoBack).not.toHaveBeenCalled()
    expect(actions.onGoForward).not.toHaveBeenCalled()
  })

  it('never leaves a sheet with Cmd+Left or Cmd+Right', () => {
    const actions = makeActions()
    focusSurface('sheet-editor')

    press(actions, { key: 'ArrowLeft', code: 'ArrowLeft' })
    press(actions, { key: 'ArrowRight', code: 'ArrowRight' })

    expect(actions.onGoBack).not.toHaveBeenCalled()
    expect(actions.onGoForward).not.toHaveBeenCalled()
  })

  it('finds in the open note with Cmd+F, except from the note list or a dialog', () => {
    const actions = makeActions()
    press(actions, { key: 'f', code: 'KeyF' })
    expect(actions.onFindInNote).toHaveBeenCalledOnce()

    for (const [name, value] of [['data-collection-layout', 'list'], ['role', 'dialog']]) {
      const surface = document.createElement('div')
      surface.setAttribute(name, value)
      surface.tabIndex = 0
      document.body.appendChild(surface)
      surface.focus()
      press(actions, { key: 'f', code: 'KeyF' })
    }
    expect(actions.onFindInNote).toHaveBeenCalledOnce()
  })
})
