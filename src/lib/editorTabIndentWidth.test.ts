import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_EDITOR_TAB_INDENT_WIDTH,
  getEditorTabIndentWidth,
  resolveEditorTabIndentWidth,
  setEditorTabIndentWidth,
  subscribeEditorTabIndentWidth
} from './editorTabIndentWidth'

afterEach(() => setEditorTabIndentWidth(DEFAULT_EDITOR_TAB_INDENT_WIDTH))

describe('editor tab indent width', () => {
  it('defaults to four and accepts only the supported widths', () => {
    expect(getEditorTabIndentWidth()).toBe(4)
    expect([2, 4, 8].map(resolveEditorTabIndentWidth)).toEqual([2, 4, 8])
    expect([0, 3, -2, '2', null].map(resolveEditorTabIndentWidth)).toEqual([4, 4, 4, 4, 4])
  })

  it('notifies active editors when the configured width changes', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeEditorTabIndentWidth(listener)

    setEditorTabIndentWidth(2)

    expect(getEditorTabIndentWidth()).toBe(2)
    expect(listener).toHaveBeenCalledWith(2)
    unsubscribe()
  })
})
