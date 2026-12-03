import { createExtension } from '@blocknote/core'
import { TextSelection } from '@tiptap/pm/state'
import { isMac } from '../utils/platform'
import { activateRichEditorCreateLink } from '../utils/richEditorCreateLink'
import { richEditorBlockSelectionPluginKey } from './richEditorBlockSelectionExtension'
import {
  consumeKeyboardEvent,
  createCaptureKeydownMount,
  isComposingKeyboardEvent,
  keyboardShortcutName,
  type RichEditorView,
  type RichEditorViewOwner,
} from './richEditorKeyboard'

type MacosShortcutEditor = RichEditorViewOwner & {
  isEditable?: boolean
  moveBlocksDown: () => void
  moveBlocksUp: () => void
  toggleStyles: (styles: { strike: true }) => void
}

type MacosShortcut = (editor: MacosShortcutEditor, view: RichEditorView) => boolean

function selectToDocumentEdge(edge: 'start' | 'end'): MacosShortcut {
  return (_editor, view) => {
    const { doc, selection, tr } = view.state
    const $edge = doc.resolve(edge === 'start' ? 0 : doc.content.size)
    view.dispatch(tr.setSelection(TextSelection.between(selection.$anchor, $edge)).scrollIntoView())
    return true
  }
}

function moveBlocks(direction: 'up' | 'down'): MacosShortcut {
  return (editor) => {
    if (editor.isEditable === false) return false
    if (direction === 'up') editor.moveBlocksUp()
    else editor.moveBlocksDown()
    return true
  }
}

function toggleStrikethrough(editor: MacosShortcutEditor): boolean {
  if (editor.isEditable !== false) editor.toggleStyles({ strike: true })
  return true
}

/** Handled even with nothing to link, so that ⌘⇧U never falls through to underline. */
function createLink(): boolean {
  activateRichEditorCreateLink()
  return true
}

const MACOS_SHORTCUTS: ReadonlyMap<string, MacosShortcut> = new Map([
  ['Shift-Cmd-ArrowDown', selectToDocumentEdge('end')],
  ['Shift-Cmd-ArrowUp', selectToDocumentEdge('start')],
  ['Ctrl-Cmd-ArrowDown', moveBlocks('down')],
  ['Ctrl-Cmd-ArrowUp', moveBlocks('up')],
  ['Shift-Cmd-u', createLink],
  ['Shift-Cmd-x', toggleStrikethrough],
  // Tiptap's own strikethrough key, which selected blocks never had.
  ['Shift-Cmd-s', () => true],
])

/** BlockNote opens its link popover on Control+K, where macOS deletes to the end of the paragraph. */
const BLOCKNOTE_CONTROL_LINK_KEY = 'Ctrl-k'

/** Whiteboards and inputs inside the editor, and selected blocks, handle their own keys. */
function editorTextOwnsEvent(event: KeyboardEvent, view: RichEditorView): boolean {
  return event.target === view.dom
    && !isComposingKeyboardEvent(event, view)
    && !richEditorBlockSelectionPluginKey.getState(view.state)
}

/** Standard macOS text shortcuts that BlockNote binds to something else. */
export const createMacosRichEditorShortcutExtension = createExtension(({ editor }) => {
  const shortcutEditor = editor as unknown as MacosShortcutEditor

  return {
    key: 'macosRichEditorShortcuts',
    mount: createCaptureKeydownMount(shortcutEditor, (event, view) => {
      if (!isMac() || !view || !editorTextOwnsEvent(event, view)) return
      const name = keyboardShortcutName(event)
      if (name === BLOCKNOTE_CONTROL_LINK_KEY) event.stopImmediatePropagation()
      const shortcut = MACOS_SHORTCUTS.get(name)
      if (shortcut?.(shortcutEditor, view)) consumeKeyboardEvent(event)
    }),
  } as const
})
