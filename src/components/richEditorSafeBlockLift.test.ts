import { BlockNoteEditor } from '@blocknote/core'
import { afterEach, describe, expect, it } from 'vitest'
import { blocksToMarkdownDirect } from '../utils/blockNoteDirectMarkdown'
import { schema } from './editorSchema'
import { createRichEditorListTabExtension } from './richEditorListTabExtension'
import { createRichEditorSafeBlockLiftExtension } from './richEditorSafeBlockLift'

type BlockSpec = { children?: BlockSpec[]; text: string; type?: string }
type Outline = [string, Outline[]]
type OutlineBlock = { children: OutlineBlock[]; content?: unknown }

const mounted: Array<() => void> = []

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.()
})

function block({ children = [], text, type = 'bulletListItem' }: BlockSpec): unknown {
  return { children: children.map(block), content: text, id: text || 'empty', type }
}

function mountEditor(blocks: BlockSpec[]) {
  const editor = BlockNoteEditor.create({
    extensions: [createRichEditorListTabExtension(), createRichEditorSafeBlockLiftExtension()],
    initialContent: blocks.map(block) as never,
    schema,
  })
  const mount = document.createElement('div')
  document.body.appendChild(mount)
  editor.mount(mount)
  mounted.push(() => {
    editor.unmount()
    mount.remove()
  })
  return editor
}

function markdownOf(blocks: unknown[]): string {
  return blocksToMarkdownDirect(blocks).markdown
}

function blockText(content: unknown): string {
  return Array.isArray(content) ? content.map((item: { text?: string }) => item.text ?? '').join('') : ''
}

function outline(blocks: OutlineBlock[]): Outline[] {
  return blocks
    .filter((item) => blockText(item.content) !== '' || item.children.length > 0)
    .map((item) => [blockText(item.content), outline(item.children)])
}

function pressShiftTab(editor: ReturnType<typeof mountEditor>): void {
  editor.prosemirrorView?.dom.dispatchEvent(new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    key: 'Tab',
    shiftKey: true,
  }))
}

function pressBackspace(editor: ReturnType<typeof mountEditor>): boolean {
  const view = editor.prosemirrorView
  if (!view) throw new Error('Expected a mounted editor view')
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Backspace' })
  return Boolean(view.someProp('handleKeyDown', (handle) => handle(view, event)))
}

const nestedWithChildrenAndSibling: BlockSpec[] = [{
  children: [
    { children: [{ text: 'Gamma' }], text: 'Beta' },
    { text: 'Delta' },
  ],
  text: 'Alpha',
}]

describe('moving nested blocks up one level (TOL-692)', () => {
  it('outdents the card list with Shift+Tab and keeps Gamma under Beta', () => {
    const editor = mountEditor([{ children: [{ children: [{ text: 'Gamma' }], text: 'Beta' }], text: 'Alpha' }])
    editor.setTextCursorPosition('Beta', 'start')

    pressShiftTab(editor)

    expect(outline(editor.document)).toEqual([['Alpha', []], ['Beta', [['Gamma', []]]]])
    expect(markdownOf(editor.document)).toBe(markdownOf(mountEditor([
      { text: 'Alpha' },
      { children: [{ text: 'Gamma' }], text: 'Beta' },
    ]).document))
  })

  it('outdents a block with children and later siblings without a TransformError', () => {
    const editor = mountEditor(nestedWithChildrenAndSibling)
    editor.setTextCursorPosition('Beta', 'end')

    expect(() => pressShiftTab(editor)).not.toThrow()

    expect(outline(editor.document)).toEqual([['Alpha', []], ['Beta', [['Gamma', []], ['Delta', []]]]])
    expect(markdownOf(editor.document)).toBe(markdownOf(mountEditor([
      { text: 'Alpha' },
      { children: [{ text: 'Gamma' }, { text: 'Delta' }], text: 'Beta' },
    ]).document))
    expect(editor.getTextCursorPosition().block.id).toBe('Beta')
  })

  it('outdents a multi-block selection whose last block has children and later siblings', () => {
    const editor = mountEditor([{
      children: [
        { text: 'Beta' },
        { children: [{ text: 'Gamma' }], text: 'Delta' },
        { text: 'Epsilon' },
      ],
      text: 'Alpha',
    }])
    editor.setSelection('Beta', 'Delta')

    expect(() => pressShiftTab(editor)).not.toThrow()

    expect(outline(editor.document)).toEqual([
      ['Alpha', []],
      ['Beta', []],
      ['Delta', [['Gamma', []], ['Epsilon', []]]],
    ])
  })

  it('keeps the existing Shift+Tab result when no merge is needed', () => {
    const editor = mountEditor([{ children: [{ text: 'Beta' }, { text: 'Delta' }], text: 'Alpha' }])
    editor.setTextCursorPosition('Beta', 'start')

    pressShiftTab(editor)

    expect(outline(editor.document)).toEqual([['Alpha', []], ['Beta', [['Delta', []]]]])
  })

  it('lifts a nested paragraph with children and later siblings on Backspace', () => {
    const editor = mountEditor([{
      children: [
        { children: [{ text: 'Gamma', type: 'paragraph' }], text: 'Beta', type: 'paragraph' },
        { text: 'Delta', type: 'paragraph' },
      ],
      text: 'Alpha',
      type: 'paragraph',
    }])
    editor.setTextCursorPosition('Beta', 'start')

    expect(pressBackspace(editor)).toBe(true)

    expect(outline(editor.document)).toEqual([['Alpha', []], ['Beta', [['Gamma', []], ['Delta', []]]]])
  })

  it('leaves Backspace to BlockNote when the block can be lifted normally', () => {
    const editor = mountEditor([{
      children: [{ text: 'Beta', type: 'paragraph' }, { text: 'Delta', type: 'paragraph' }],
      text: 'Alpha',
      type: 'paragraph',
    }])
    editor.setTextCursorPosition('Beta', 'start')

    expect(pressBackspace(editor)).toBe(true)

    expect(outline(editor.document)).toEqual([['Alpha', []], ['Beta', [['Delta', []]]]])
  })
})
