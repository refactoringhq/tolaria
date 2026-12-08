import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_EDITOR_TAB_INDENT_WIDTH, setEditorTabIndentWidth } from '../lib/editorTabIndentWidth'
import { createRichEditorTextTabExtension } from './richEditorTextTabExtension'

describe('createRichEditorTextTabExtension', () => {
  afterEach(() => setEditorTabIndentWidth(DEFAULT_EDITOR_TAB_INDENT_WIDTH))

  it('inserts the selected number of spaces in ordinary prose', () => {
    setEditorTabIndentWidth(2)
    let keydown: ((event: KeyboardEvent) => void) | undefined
    const insertText = vi.fn()
    const editor = {
      getTextCursorPosition: () => ({ block: { type: 'paragraph' } }),
      transact: (apply: (transaction: { insertText: typeof insertText }) => boolean) => apply({ insertText })
    }
    const extension = createRichEditorTextTabExtension()({
      editor: editor as never
    })
    const controller = new AbortController()
    extension.mount?.({
      dom: {
        addEventListener: (_type: string, handler: (event: KeyboardEvent) => void) => {
          keydown = handler
        }
      } as never,
      root: document,
      signal: controller.signal
    })
    const event = {
      key: 'Tab',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      isComposing: false,
      keyCode: 9,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      stopImmediatePropagation: vi.fn()
    } as unknown as KeyboardEvent & {
      preventDefault: ReturnType<typeof vi.fn>
    }

    keydown?.(event)

    expect(insertText).toHaveBeenCalledWith('  ')
    expect(event.preventDefault).toHaveBeenCalled()
    controller.abort()
  })
})
