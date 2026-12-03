import type { EditorBridge } from '@10play/tentap-editor'
import {
  nativeWysiwygMarkdownBlockProbePayloads,
  nativeWysiwygMarkdownBlockProbePlainTextPayload,
  nativeWysiwygMarkdownBlockProbeTableGrowthJson
} from '../../qa/nativeWysiwygMarkdownBlockProbe'
import { readMobileClipboardText } from '../../workspace/mobileClipboard'
import { nativeWysiwygDocumentWithInputTransforms } from '../../workspace/mobileWysiwygInputTransforms'
import type {
  EditorStateReadableBridge,
  NativeTentapEditorSurfaceProps,
  NativeWysiwygDocumentBuilder,
  NativeWysiwygEditorState,
  SelectionSettableEditorBridge
} from './MobileNativeEditor.types'
import { isJsonReadableEditorBridge } from './MobileWysiwygDocumentReads.native'
import {
  isContentSettableEditorBridge,
  type NativeTentapEditorRefs
} from './MobileWysiwygEditorLifecycle.native'
import {
  nativeWysiwygDocumentWithExternalLink,
  nativeWysiwygDocumentWithoutExternalLink
} from './MobileWysiwygExternalLinkBridgeModel'
import type { NativeWysiwygCommandBridge } from './MobileWysiwygFormatCommands'
import {
  type NativeWysiwygInlineAutocomplete,
  type NativeWysiwygMarkdownBlockPayload,
  type NativeWysiwygSelection,
  nativeWysiwygDocumentWithInsertedAttachment,
  nativeWysiwygDocumentWithInsertedMarkdownBlock,
  nativeWysiwygDocumentWithInsertedPlainText,
  nativeWysiwygDocumentWithInsertedWikilink,
  nativeWysiwygInlineAutocompleteAtSelection
} from './MobileWysiwygWikilinkBridgeModel'
import { nativeWysiwygBlockMathRenderProof } from './useMobileNativeEditorProbes'

export async function insertImportedAttachment(
  onImportAttachment: NativeTentapEditorSurfaceProps['onImportAttachment'],
  insertAttachment: NativeTentapEditorSurfaceProps['insertAttachment']
) {
  const attachment = await onImportAttachment?.()
  if (attachment) insertAttachment(attachment)
}

export async function insertClipboardPlainText(
  insertPlainText: NativeTentapEditorSurfaceProps['insertPlainText']
) {
  const text = await readMobileClipboardText()
  if (text) insertPlainText({ text })
}

export function settleNativeWysiwygEditorContent(): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, 60)
  })
}

export const insertWikilinkIntoNativeEditor = createNativeEditorInserter(
  nativeWysiwygDocumentWithInsertedWikilink
)
export const insertAttachmentIntoNativeEditor = createNativeEditorInserter(
  nativeWysiwygDocumentWithInsertedAttachment
)
export const insertMarkdownBlockIntoNativeEditor = createNativeEditorInserter(
  nativeWysiwygDocumentWithInsertedMarkdownBlock
)
export const insertPlainTextIntoNativeEditor = createNativeEditorInserter(
  nativeWysiwygDocumentWithInsertedPlainText
)

function createNativeEditorInserter<Payload>(buildDocument: NativeWysiwygDocumentBuilder<Payload>) {
  return (editor: EditorBridge | null, payload: Payload, selection?: NativeWysiwygSelection) =>
    insertPayloadIntoNativeEditor({
      buildDocument,
      editor,
      payload,
      selection
    })
}

async function insertMarkdownBlocksIntoNativeEditor(
  editor: EditorBridge | null,
  payloads: NativeWysiwygMarkdownBlockPayload[],
  refs: NativeTentapEditorRefs
): Promise<boolean> {
  if (!isJsonReadableEditorBridge(editor) || !isContentSettableEditorBridge(editor)) return false

  let nextJson: unknown = await editor.getJSON()
  const plainTextJson = nativeWysiwygDocumentWithInsertedPlainText({
    json: nextJson,
    payload: nativeWysiwygMarkdownBlockProbePlainTextPayload()
  })
  if (!plainTextJson) return false

  nextJson = plainTextJson
  for (const payload of payloads) {
    const insertedJson = nativeWysiwygDocumentWithInsertedMarkdownBlock({
      json: nextJson,
      payload
    })
    if (!insertedJson) return false
    nextJson = insertedJson
  }
  nextJson = nativeWysiwygMarkdownBlockProbeTableGrowthJson(nextJson)
  editor.setContent(nextJson)
  refs.markdownBlockRenderProofRef.current = await nativeWysiwygBlockMathRenderProof(editor)
  refs.markdownBlockProofReadyRef.current = true
  return true
}

export function insertNativeWysiwygMarkdownBlockProbe(
  editor: EditorBridge | null,
  refs: NativeTentapEditorRefs
): Promise<boolean> {
  return insertMarkdownBlocksIntoNativeEditor(
    editor,
    nativeWysiwygMarkdownBlockProbePayloads(),
    refs
  )
}

async function insertPayloadIntoNativeEditor<Payload>({
  editor,
  payload,
  selection,
  buildDocument
}: {
  editor: EditorBridge | null
  payload: Payload
  selection?: NativeWysiwygSelection
  buildDocument: NativeWysiwygDocumentBuilder<Payload>
}): Promise<boolean> {
  if (!isJsonReadableEditorBridge(editor) || !isContentSettableEditorBridge(editor)) return false

  const json = await editor.getJSON()
  const nextJson = buildDocument({
    json,
    payload,
    selection: selection ?? nativeWysiwygEditorSelection(editor)
  })
  if (!nextJson) return false

  editor.setContent(nextJson)
  return true
}

export function nativeWysiwygEditorSelection(
  editor: EditorBridge
): NativeWysiwygSelection | undefined {
  const selection = nativeWysiwygEditorState(editor)?.selection
  if (typeof selection?.from !== 'number' || typeof selection.to !== 'number') return undefined

  return {
    from: selection.from,
    to: selection.to
  }
}

export const nativeWysiwygEditorState = (
  editor: EditorBridge | null
): NativeWysiwygEditorState | null =>
  isEditorStateReadableBridge(editor) ? editor.getEditorState() : null

export function applyNativeWysiwygExternalLink(
  editor: EditorBridge,
  options: {
    url: string | null
    flushEditorDocument: () => void
    selection?: NativeWysiwygSelection
    label?: string
  }
): void {
  const { url, flushEditorDocument, selection, label } = options
  if (selection && isSelectionSettableEditorBridge(editor)) {
    editor.setSelection(selection.from, selection.to)
  }
  if (url === null) {
    void updateNativeExternalLink(editor, flushEditorDocument, json =>
      nativeWysiwygDocumentWithoutExternalLink({ json, selection })
    )
    return
  }

  if (label !== undefined && selection) {
    void updateNativeExternalLink(editor, flushEditorDocument, json =>
      nativeWysiwygDocumentWithExternalLink({
        json,
        href: url,
        label,
        selection
      })
    )
    return
  }

  const commandBridge = editor as NativeWysiwygCommandBridge
  if (typeof commandBridge.setLink !== 'function') return

  commandBridge.setLink(url)
  setTimeout(flushEditorDocument, 250)
}

async function updateNativeExternalLink(
  editor: EditorBridge,
  flushEditorDocument: () => void,
  buildDocument: (json: unknown) => unknown | null
): Promise<void> {
  if (!isJsonReadableEditorBridge(editor) || !isContentSettableEditorBridge(editor)) return
  const nextJson = buildDocument(await editor.getJSON())
  if (!nextJson) return
  editor.setContent(nextJson)
  setTimeout(flushEditorDocument, 250)
}

export async function applyNativeWysiwygInputTransforms(
  editor: EditorBridge | null
): Promise<boolean> {
  if (!isJsonReadableEditorBridge(editor) || !isContentSettableEditorBridge(editor)) return false

  const nextJson = nativeWysiwygDocumentWithInputTransforms({
    json: await editor.getJSON(),
    selection: nativeWysiwygEditorSelection(editor)
  })
  if (!nextJson) return false

  editor.setContent(nextJson)
  return true
}

export async function detectNativeWysiwygInlineAutocomplete(
  editor: EditorBridge | null
): Promise<NativeWysiwygInlineAutocomplete | null> {
  if (!isJsonReadableEditorBridge(editor)) return null

  return nativeWysiwygInlineAutocompleteAtSelection({
    json: await editor.getJSON(),
    selection: nativeWysiwygEditorSelection(editor)
  })
}

function isEditorStateReadableBridge(
  editor: EditorBridge | null
): editor is EditorStateReadableBridge {
  return typeof (editor as Partial<EditorStateReadableBridge> | null)?.getEditorState === 'function'
}

function isSelectionSettableEditorBridge(
  editor: EditorBridge | null
): editor is SelectionSettableEditorBridge {
  return (
    typeof (editor as Partial<SelectionSettableEditorBridge> | null)?.setSelection === 'function'
  )
}
