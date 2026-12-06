import { BlockNoteEditor } from '@blocknote/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import { schema } from './editorSchema'
import { createMacosRichEditorShortcutExtension } from './macosRichEditorShortcutExtension'
import {
  createRichEditorBlockSelectionExtension,
  richEditorBlockSelectionPluginKey,
} from './richEditorBlockSelectionExtension'

const cleanups: Array<() => void> = []

function mountEditor() {
  const mount = document.createElement('div')
  document.body.appendChild(mount)
  const editor = BlockNoteEditor.create({
    schema,
    extensions: [createMacosRichEditorShortcutExtension(), createRichEditorBlockSelectionExtension()],
    initialContent: ['one', 'two', 'three'].map((id) => ({ id, type: 'paragraph' as const, content: id })),
  })
  editor.mount(mount)
  cleanups.push(() => {
    editor._tiptapEditor.destroy()
    mount.remove()
  })
  editor.setTextCursorPosition('two', 'start')
  return editor
}

type TestEditor = ReturnType<typeof mountEditor>

function press(editor: TestEditor, key: string, modifiers: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers })
  editor._tiptapEditor.view.dom.dispatchEvent(event)
  return event
}

function selectedText(editor: TestEditor): string {
  const { doc, selection } = editor._tiptapEditor.state
  return doc.textBetween(selection.from, selection.to, '|')
}

function blockOrder(editor: TestEditor): string[] {
  return editor.document.map((block) => block.id).filter((id) => ['one', 'two', 'three'].includes(id))
}

function selectedBlocks(editor: TestEditor): string[] | undefined {
  return richEditorBlockSelectionPluginKey.getState(editor._tiptapEditor.state)?.blockIds
}

describe('macOS rich editor shortcuts', () => {
  beforeEach(() => mockMacosPlatform())

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => { cleanup() })
    vi.restoreAllMocks()
  })

  it('selects to the end of the note with Cmd+Shift+Down', () => {
    const editor = mountEditor()

    press(editor, 'ArrowDown', { metaKey: true, shiftKey: true })

    expect(selectedText(editor)).toBe('two|three')
    expect(blockOrder(editor)).toEqual(['one', 'two', 'three'])
  })

  it('leaves Control+K to macOS', () => {
    const editor = mountEditor()
    const onKeyDown = vi.fn()
    editor._tiptapEditor.view.dom.addEventListener('keydown', onKeyDown)

    const event = press(editor, 'k', { ctrlKey: true })

    expect(onKeyDown).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('moves the block down with Control+Cmd+Down', () => {
    const editor = mountEditor()

    press(editor, 'ArrowDown', { ctrlKey: true, metaKey: true })

    expect(blockOrder(editor)).toEqual(['one', 'three', 'two'])
  })

  it('extends selected blocks to the end of the note with Cmd+Shift+Down', () => {
    const editor = mountEditor()
    press(editor, 'Escape')

    press(editor, 'ArrowDown', { metaKey: true, shiftKey: true })
    expect(selectedBlocks(editor)?.slice(0, 2)).toEqual(['two', 'three'])
    expect(blockOrder(editor)).toEqual(['one', 'two', 'three'])
  })

  it('moves selected blocks down with Control+Cmd+Down', () => {
    const editor = mountEditor()
    press(editor, 'Escape')

    press(editor, 'ArrowDown', { ctrlKey: true, metaKey: true })
    expect(blockOrder(editor)).toEqual(['one', 'three', 'two'])
  })

  it('selects to the start of the note with Cmd+Shift+Up', () => {
    const editor = mountEditor()
    editor.setTextCursorPosition('two', 'end')

    press(editor, 'ArrowUp', { metaKey: true, shiftKey: true })

    expect(selectedText(editor)).toBe('one|two')
    expect(blockOrder(editor)).toEqual(['one', 'two', 'three'])
  })

  it('moves the block up with Control+Cmd+Up', () => {
    const editor = mountEditor()

    press(editor, 'ArrowUp', { ctrlKey: true, metaKey: true })

    expect(blockOrder(editor)).toEqual(['two', 'one', 'three'])
  })

  it('extends selected blocks to the start of the note with Cmd+Shift+Up', () => {
    const editor = mountEditor()
    press(editor, 'Escape')

    press(editor, 'ArrowUp', { metaKey: true, shiftKey: true })

    expect(selectedBlocks(editor)).toEqual(['one', 'two'])
  })

  it('opens the link popover with Cmd+Shift+U', () => {
    const editor = mountEditor()
    const button = document.createElement('button')
    button.dataset.test = 'createLink'
    const click = vi.spyOn(button, 'click')
    document.body.appendChild(button)
    cleanups.push(() => button.remove())

    const event = press(editor, 'u', { metaKey: true, shiftKey: true })

    expect(click).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(true)
  })

  it('returns to the text when typing after Escape selected the block', () => {
    const editor = mountEditor()
    press(editor, 'Escape')

    const event = press(editor, 'a')

    expect(event.defaultPrevented).toBe(false)
    expect(selectedBlocks(editor)).toBeUndefined()
    expect(editor.getTextCursorPosition().block.id).toBe('two')
  })

  it('keeps a selected divider when typing', () => {
    const editor = mountEditor()
    editor.insertBlocks([{ id: 'divider', type: 'divider' }], 'two', 'after')
    const view = editor._tiptapEditor.view
    view.dispatch(view.state.tr.setMeta(richEditorBlockSelectionPluginKey, { type: 'set', blockIds: ['divider'] }))

    const event = press(editor, 'a')

    expect(event.defaultPrevented).toBe(true)
    expect(selectedBlocks(editor)).toEqual(['divider'])
  })

  it('toggles strikethrough with Cmd+Shift+X only', () => {
    const editor = mountEditor()
    const isStruck = () => JSON.stringify(editor.getBlock('two')?.content).includes('strike')
    press(editor, 'ArrowDown', { metaKey: true, shiftKey: true })

    press(editor, 's', { metaKey: true, shiftKey: true })
    expect(isStruck()).toBe(false)

    press(editor, 'x', { metaKey: true, shiftKey: true })
    expect(isStruck()).toBe(true)
  })
})
