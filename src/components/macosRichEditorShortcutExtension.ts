import { createExtension } from '@blocknote/core'
import { TextSelection } from '@tiptap/pm/state'
import { isMac } from '../utils/platform'
import { richEditorBlockSelectionPluginKey } from './richEditorBlockSelectionExtension'
import {
  consumeKeyboardEvent,
  createCaptureKeydownMount,
  isComposingKeyboardEvent,
  type RichEditorView,
  type RichEditorViewOwner,
} from './richEditorKeyboard'

type MacosShortcutEditor = RichEditorViewOwner & {
  isEditable?: boolean
  moveBlocksDown: () => void
}

type MacosShortcut = (editor: MacosShortcutEditor, view: RichEditorView) => boolean

function selectToDocumentEnd(_editor: MacosShortcutEditor, view: RichEditorView): boolean {
  const { doc, selection, tr } = view.state
  const edge = doc.resolve(doc.content.size)
  view.dispatch(tr.setSelection(TextSelection.between(selection.$anchor, edge)).scrollIntoView())
  return true
}

function moveBlocksDown(editor: MacosShortcutEditor): boolean {
  if (editor.isEditable === false) return false
  editor.moveBlocksDown()
  return true
}

const MACOS_SHORTCUTS: ReadonlyMap<string, MacosShortcut> = new Map([
  ['Shift-Cmd-ArrowDown', selectToDocumentEnd],
  ['Ctrl-Cmd-ArrowDown', moveBlocksDown],
])

function shortcutName(event: KeyboardEvent): string {
  return [
    event.ctrlKey && 'Ctrl',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
    event.metaKey && 'Cmd',
    event.key,
  ].filter(Boolean).join('-')
}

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
      const shortcut = MACOS_SHORTCUTS.get(shortcutName(event))
      if (shortcut?.(shortcutEditor, view)) consumeKeyboardEvent(event)
    }),
  } as const
})
