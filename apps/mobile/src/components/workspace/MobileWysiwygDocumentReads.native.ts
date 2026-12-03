import {
  BridgeExtension,
  CoreBridge,
  CoreEditorActionType,
  type EditorBridge,
  type TenTapStartKit
} from '@10play/tentap-editor'
import { MobileWysiwygHorizontalRuleBridge } from './MobileWysiwygHorizontalRuleBridge.native'
import {
  createMobileEditorDocumentRequests,
  type MobileEditorDocumentReadMessage
} from './mobileEditorDocumentRequests'
import { mobileWysiwygLinkActionType } from './mobileWysiwygLinkRouting'

type SendCoreMessage = Parameters<NonNullable<typeof CoreBridge.extendEditorInstance>>[0]

export type NativeMobileWysiwygLinkAction = {
  href: string
  intent: 'menu' | 'open'
  label?: string
  selection?: { from: number; to: number }
}

export function isJsonReadableEditorBridge(
  editor: EditorBridge | null
): editor is EditorBridge & { getJSON: () => Promise<unknown> } {
  return typeof editor?.getJSON === 'function'
}

/** Override only native read callbacks; the bundled CoreBridge wire format is unchanged. */
export function createMobileEditorDocumentBridge(
  extensions: typeof TenTapStartKit,
  onLinkAction?: (action: NativeMobileWysiwygLinkAction) => void
) {
  const requests = createMobileEditorDocumentRequests()
  let ready = false
  const extendCore = CoreBridge.extendEditorInstance
  if (!extendCore) throw new Error('editorCoreBridgeUnavailable')
  const bridge = new BridgeExtension({
    ...CoreBridge,
    forceName: CoreBridge.name,
    extendEditorInstance: (...args: Parameters<typeof extendCore>) => ({
      ...extendCore(...args),
      getJSON: () => requests.readJSON(message => sendCoreRead(args[0], message)),
      getHTML: () => requests.readHTML(message => sendCoreRead(args[0], message)),
      getText: () => requests.readText(message => sendCoreRead(args[0], message))
    }),
    onEditorMessage: (message, editor) => {
      if (message.type === CoreEditorActionType.EditorReady) ready = true
      if (handleMobileLinkMessage(message, onLinkAction)) return true
      return requests.receive(message) || (CoreBridge.onEditorMessage?.(message, editor) ?? false)
    }
  })
  return {
    extensions: [...extensions, MobileWysiwygHorizontalRuleBridge, bridge],
    requests,
    isReady: () => ready
  }
}

function handleMobileLinkMessage(
  message: { type: string; payload?: unknown },
  onLinkAction?: (action: NativeMobileWysiwygLinkAction) => void
): boolean {
  const action = mobileLinkAction(message)
  if (!action) return false
  onLinkAction?.(action)
  return true
}

function mobileLinkAction(message: {
  type: string
  payload?: unknown
}): NativeMobileWysiwygLinkAction | null {
  if (message.type !== 'action' || !isRecord(message.payload)) return null
  if (message.payload.type !== mobileWysiwygLinkActionType) return null
  return parseMobileLinkPayload(message.payload.payload)
}

function parseMobileLinkPayload(value: unknown): NativeMobileWysiwygLinkAction | null {
  if (!isRecord(value) || typeof value.href !== 'string') return null
  const selection = readSelection(value.selection)
  return {
    href: value.href,
    intent: value.intent === 'menu' ? 'menu' : 'open',
    ...(typeof value.label === 'string' ? { label: value.label } : {}),
    ...(selection ? { selection } : {})
  }
}

function readSelection(value: unknown): { from: number; to: number } | undefined {
  if (!isRecord(value)) return undefined
  if (!isFiniteNumber(value.from) || !isFiniteNumber(value.to)) return undefined
  if (value.to <= value.from) return undefined
  return { from: value.from, to: value.to }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function sendCoreRead(send: SendCoreMessage, { type, payload }: MobileEditorDocumentReadMessage) {
  switch (type) {
    case 'get-json':
      send({ type: CoreEditorActionType.GetJSON, payload })
      return
    case 'get-html':
      send({ type: CoreEditorActionType.GetHTML, payload })
      return
    case 'get-text':
      send({ type: CoreEditorActionType.GetText, payload })
      return
  }
}
