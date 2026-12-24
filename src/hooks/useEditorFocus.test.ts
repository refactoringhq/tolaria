import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { requestEditorFocus, useEditorFocus } from './useEditorFocus'
import type { FocusableEditor } from './editorFocusUtils'
import { resumeEditorFocus, suspendEditorFocus } from './editorFocusOwnership'
import { trackEvent } from '../lib/telemetry'

vi.mock('../lib/telemetry', () => ({
  trackEvent: vi.fn(),
}))

function makeTiptapMock(hasHeading: boolean | Array<number | null> = true, headingNodeSize = 15) {
  const headingSizes = Array.isArray(hasHeading)
    ? hasHeading
    : [hasHeading ? headingNodeSize : null]
  const chainResult = { setTextSelection: vi.fn().mockReturnThis(), run: vi.fn() }
  let headingAttempt = 0
  const descendantsMock = vi.fn().mockImplementation((cb: (node: { type: { name: string }; nodeSize: number }, pos: number) => boolean | undefined) => {
    const currentHeadingSize = headingSizes[Math.min(headingAttempt, headingSizes.length - 1)]
    headingAttempt += 1
    if (currentHeadingSize !== null) cb({ type: { name: 'heading' }, nodeSize: currentHeadingSize }, 2)
  })
  return {
    state: { doc: { descendants: descendantsMock } },
    chain: vi.fn(() => chainResult),
    _chainResult: chainResult,
    _descendantsMock: descendantsMock,
  }
}

function expectSelectionRange(
  tiptap: ReturnType<typeof makeTiptapMock>,
  range: { from: number; to: number },
) {
  expect(tiptap.chain).toHaveBeenCalled()
  expect(tiptap._chainResult.setTextSelection).toHaveBeenCalledWith(range)
  expect(tiptap._chainResult.run).toHaveBeenCalled()
}

const NEW_NOTE_PATH = '/vault/new-note.md'

function mockImmediateAnimationFrame() {
  return vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 0 })
}

function dispatchFocusEditor(detail?: { path?: string; selectTitle?: boolean }) {
  window.dispatchEvent(new CustomEvent('laputa:focus-editor', { detail }))
}

function dispatchTabSwapped(path: string) {
  window.dispatchEvent(new CustomEvent('laputa:editor-tab-swapped', { detail: { path } }))
}

function focusDocumentBody() {
  document.body.tabIndex = -1
  document.body.focus()
}

describe('useEditorFocus', () => {
  afterEach(() => {
    resumeEditorFocus()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  function setup(
    isMounted: boolean,
    tiptap?: ReturnType<typeof makeTiptapMock>,
    editorOverrides: Record<string, unknown> = {},
  ) {
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    editable.tabIndex = -1
    document.body.appendChild(editable)
    const editor = {
      focus: vi.fn(() => editable.focus()),
      _tiptapEditor: tiptap,
      ...editorOverrides,
    } as FocusableEditor & Record<string, unknown>
    const mountedRef = { current: isMounted }
    const hook = renderHook(() => useEditorFocus(editor, mountedRef))
    return { editor, tiptap, editable, unmount: hook.unmount }
  }

  it('focuses editor via rAF when already mounted', async () => {
    const rAF = mockImmediateAnimationFrame()
    const { editor } = setup(true)

    dispatchFocusEditor()

    expect(rAF).toHaveBeenCalled()
    expect(editor.focus).toHaveBeenCalled()
  })

  it('focuses editor via setTimeout when not yet mounted', () => {
    vi.useFakeTimers()
    const { editor } = setup(false)

    dispatchFocusEditor()

    expect(editor.focus).not.toHaveBeenCalled()
    vi.advanceTimersByTime(80)
    expect(editor.focus).toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('waits for the matching tab swap event when a target path is provided', () => {
    const rAF = mockImmediateAnimationFrame()
    vi.spyOn(window, 'setTimeout')
    const { editor } = setup(true)

    dispatchFocusEditor({ path: NEW_NOTE_PATH })

    expect(editor.focus).not.toHaveBeenCalled()
    expect(rAF).not.toHaveBeenCalled()

    dispatchTabSwapped('/vault/other.md')
    expect(editor.focus).not.toHaveBeenCalled()

    dispatchTabSwapped(NEW_NOTE_PATH)
    expect(rAF).toHaveBeenCalled()
    expect(editor.focus).toHaveBeenCalled()
  })

  it('recovers new-note focus when late rendering returns focus to the document chrome', () => {
    vi.useFakeTimers()
    mockImmediateAnimationFrame()
    const { editor } = setup(true)

    dispatchFocusEditor({ path: NEW_NOTE_PATH })
    dispatchTabSwapped(NEW_NOTE_PATH)
    expect(editor.focus).toHaveBeenCalledTimes(1)

    focusDocumentBody()
    vi.advanceTimersByTime(200)

    expect(editor.focus).toHaveBeenCalledTimes(2)

    document.body.focus()
    vi.advanceTimersByTime(400)

    expect(editor.focus).toHaveBeenCalledTimes(3)

    document.body.focus()
    vi.advanceTimersByTime(600)

    expect(editor.focus).toHaveBeenCalledTimes(4)

    document.body.focus()
    vi.advanceTimersByTime(1_000)

    expect(editor.focus).toHaveBeenCalledTimes(5)

    document.body.focus()
    vi.advanceTimersByTime(2_000)

    expect(editor.focus).toHaveBeenCalledTimes(6)
    vi.useRealTimers()
  })

  it('recovers document focus while the editor mount ref is still settling', () => {
    vi.useFakeTimers()
    mockImmediateAnimationFrame()
    const { editor } = setup(false)

    dispatchFocusEditor({ path: NEW_NOTE_PATH })
    dispatchTabSwapped(NEW_NOTE_PATH)
    vi.advanceTimersByTime(80)
    expect(editor.focus).toHaveBeenCalledTimes(1)

    focusDocumentBody()
    vi.advanceTimersByTime(80)

    expect(editor.focus).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('resumes editor focus ownership for an explicit new-note target', () => {
    mockImmediateAnimationFrame()
    const { editor } = setup(true)
    suspendEditorFocus(document.body)

    dispatchFocusEditor({ path: NEW_NOTE_PATH })
    dispatchTabSwapped(NEW_NOTE_PATH)

    expect(editor.focus).toHaveBeenCalledTimes(1)
  })

  it('moves focus from the control that explicitly created the note', () => {
    mockImmediateAnimationFrame()
    const { editor } = setup(true)
    const createButton = document.createElement('button')
    document.body.appendChild(createButton)
    createButton.focus()

    dispatchFocusEditor({ path: NEW_NOTE_PATH })
    dispatchTabSwapped(NEW_NOTE_PATH)

    expect(editor.focus).toHaveBeenCalledTimes(1)
  })

  it('reclaims focus ownership when the launching surface suspends it during the tab swap', () => {
    vi.useFakeTimers()
    mockImmediateAnimationFrame()
    const { editor } = setup(true)

    dispatchFocusEditor({ path: NEW_NOTE_PATH })
    suspendEditorFocus(document.body)
    dispatchTabSwapped(NEW_NOTE_PATH)

    expect(editor.focus).toHaveBeenCalledTimes(1)

    suspendEditorFocus(document.body)
    focusDocumentBody()
    vi.advanceTimersByTime(200)

    expect(editor.focus).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('carries a pending focus request across an editor remount', () => {
    vi.useFakeTimers()
    mockImmediateAnimationFrame()
    requestEditorFocus({ path: '/vault/new-note.md', selectTitle: true })

    const first = setup(true)
    first.unmount()
    const second = setup(true)
    dispatchTabSwapped(NEW_NOTE_PATH)

    expect(first.editor.focus).not.toHaveBeenCalled()
    expect(second.editor.focus).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('falls back to focusing when the swap event never arrives', () => {
    vi.useFakeTimers()
    const rAF = mockImmediateAnimationFrame()
    const { editor } = setup(true)

    dispatchFocusEditor({ path: NEW_NOTE_PATH })

    expect(editor.focus).not.toHaveBeenCalled()
    vi.advanceTimersByTime(249)
    expect(editor.focus).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(rAF).toHaveBeenCalled()
    expect(editor.focus).toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('cleans up event listener on unmount', () => {
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    editable.tabIndex = -1
    document.body.appendChild(editable)
    const editor = { focus: vi.fn(() => editable.focus()) } as unknown as FocusableEditor
    const mountedRef = { current: true }
    const { unmount } = renderHook(() => useEditorFocus(editor, mountedRef))

    unmount()
    mockImmediateAnimationFrame()
    dispatchFocusEditor()

    expect(editor.focus).not.toHaveBeenCalled()
  })

  it('falls back to focusing the editable DOM node when editor.focus does not make it active', () => {
    mockImmediateAnimationFrame()
    const editable = document.createElement('div')
    editable.className = 'ProseMirror'
    editable.setAttribute('contenteditable', 'true')
    editable.tabIndex = -1
    document.body.appendChild(editable)
    const editableFocus = vi.spyOn(editable, 'focus')
    const editor = { focus: vi.fn(), _tiptapEditor: undefined } as unknown as FocusableEditor
    const mountedRef = { current: true }
    renderHook(() => useEditorFocus(editor, mountedRef))

    dispatchFocusEditor()

    expect(editor.focus).toHaveBeenCalled()
    expect(editableFocus).toHaveBeenCalled()
  })

  describe('selectTitle behavior', () => {
    it('selects H1 text when selectTitle is true and editor is mounted', () => {
      mockImmediateAnimationFrame()
      const tiptap = makeTiptapMock(true)
      const { editor } = setup(true, tiptap)

      dispatchFocusEditor({ selectTitle: true })

      expect(editor.focus).toHaveBeenCalled()
      expectSelectionRange(tiptap, { from: 3, to: 16 })
    })

    it('does not select title when selectTitle is false (default)', () => {
      mockImmediateAnimationFrame()
      const tiptap = makeTiptapMock(true)
      const { editor } = setup(true, tiptap)

      dispatchFocusEditor({ selectTitle: false })

      expect(editor.focus).toHaveBeenCalled()
      expect(tiptap.chain).not.toHaveBeenCalled()
    })

    it('does not select title when selectTitle is absent from event detail', () => {
      mockImmediateAnimationFrame()
      const tiptap = makeTiptapMock(true)
      const { editor } = setup(true, tiptap)

      dispatchFocusEditor()

      expect(editor.focus).toHaveBeenCalled()
      expect(tiptap.chain).not.toHaveBeenCalled()
    })

    it('skips selection when no heading found in document', () => {
      mockImmediateAnimationFrame()
      const tiptap = makeTiptapMock(false)
      const { editor } = setup(true, tiptap)

      dispatchFocusEditor({ selectTitle: true })

      expect(editor.focus).toHaveBeenCalled()
      expect(tiptap.chain).not.toHaveBeenCalled()
    })

    it('places a text cursor inside an empty H1 instead of selecting through the next block', () => {
      mockImmediateAnimationFrame()
      const tiptap = makeTiptapMock(true)
      const setTextCursorPosition = vi.fn()
      const { editor } = setup(true, tiptap, {
        document: [
          { id: 'title', type: 'heading', props: { level: 1 }, content: [] },
          { id: 'body', type: 'paragraph', props: {}, content: [] },
        ],
        setTextCursorPosition,
      })

      dispatchFocusEditor({ selectTitle: true })

      expect(editor.focus).toHaveBeenCalled()
      expect(setTextCursorPosition).toHaveBeenCalledWith('title', 'start')
      expect(tiptap.chain).not.toHaveBeenCalled()
    })

    it('selects H1 text after timeout when editor not yet mounted', () => {
      vi.useFakeTimers()
      // Mock rAF synchronously so the deferred selectFirstHeading call inside doFocus
      // runs immediately when requestAnimationFrame is invoked, keeping the test simple.
      mockImmediateAnimationFrame()
      const tiptap = makeTiptapMock(true)
      const { editor } = setup(false, tiptap)

      dispatchFocusEditor({ selectTitle: true })

      expect(editor.focus).not.toHaveBeenCalled()
      vi.advanceTimersByTime(80)
      expect(editor.focus).toHaveBeenCalled()
      expect(tiptap.chain).toHaveBeenCalled()
      expect(tiptap._chainResult.setTextSelection).toHaveBeenCalledWith({ from: 3, to: 16 })
      vi.useRealTimers()
    })

    it('selection happens in second rAF (not first), allowing content swap to complete', () => {
      // Verify the double-rAF contract: focus in rAF1, selection deferred to rAF2.
      // This ensures the new note's blocks are applied (via queueMicrotask between frames)
      // before selectFirstHeading runs.
      const callbacks: FrameRequestCallback[] = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        callbacks.push(cb)
        return callbacks.length
      })
      const tiptap = makeTiptapMock(true)
      const { editor } = setup(true, tiptap)

      dispatchFocusEditor({ selectTitle: true })

      // rAF 1 is scheduled (doFocus)
      expect(callbacks.length).toBe(1)
      callbacks[0](0)

      // After rAF 1: editor focused, but selection NOT yet triggered
      expect(editor.focus).toHaveBeenCalled()
      expect(tiptap.chain).not.toHaveBeenCalled()

      // rAF 2 is now scheduled (selectFirstHeading)
      expect(callbacks.length).toBe(2)
      callbacks[1](0)

      // After rAF 2: heading is selected
      expectSelectionRange(tiptap, { from: 3, to: 16 })
    })

    it('retries title selection until the heading arrives on a later frame', () => {
      const callbacks: FrameRequestCallback[] = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        callbacks.push(cb)
        return callbacks.length
      })
      const tiptap = makeTiptapMock([null, 15])
      const { editor } = setup(true, tiptap)

      dispatchFocusEditor({ selectTitle: true })

      expect(callbacks.length).toBe(1)
      callbacks[0](0)

      expect(editor.focus).toHaveBeenCalled()
      expect(tiptap.chain).not.toHaveBeenCalled()

      expect(callbacks.length).toBe(2)
      callbacks[1](0)

      expect(tiptap.chain).not.toHaveBeenCalled()
      expect(callbacks.length).toBe(3)

      callbacks[2](0)

      expectSelectionRange(tiptap, { from: 3, to: 16 })
    })

    it('recovers and retries a mismatched title-selection transaction', () => {
      mockImmediateAnimationFrame()
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const tiptap = makeTiptapMock(true)
      tiptap._chainResult.run.mockImplementationOnce(() => {
        throw new RangeError('Applying a mismatched transaction')
      })
      const { editor } = setup(true, tiptap)

      dispatchFocusEditor({ selectTitle: true })

      expect(editor.focus).toHaveBeenCalled()
      expect(tiptap._chainResult.run).toHaveBeenCalledTimes(2)
      expect(consoleWarn).toHaveBeenCalledWith(
        '[editor] Recovered rich-editor transform error:',
        expect.any(RangeError),
      )
      expect(trackEvent).toHaveBeenCalledWith('rich_editor_transform_error_recovered', {
        reason: 'mismatched_transaction',
      })
    })

    it('collapses selection to the caret for an empty H1', () => {
      mockImmediateAnimationFrame()
      const tiptap = makeTiptapMock(true, 2)
      const { editor } = setup(true, tiptap)

      dispatchFocusEditor({ selectTitle: true })

      expect(editor.focus).toHaveBeenCalled()
      expectSelectionRange(tiptap, { from: 3, to: 3 })
    })
  })
})
