import type { EditorBridge } from '@10play/tentap-editor'
import { expect, it, vi } from 'vitest'
import { createMobileEditorDocumentBridge } from './MobileWysiwygDocumentReads.native'

const sdk = vi.hoisted(() => ({ onMessage: vi.fn(() => false) }))
vi.mock('@10play/tentap-editor', () => ({
  BridgeExtension: class {
    constructor(options: object) {
      Object.assign(this, options)
    }
  },
  CoreBridge: {
    name: 'coreBridge',
    extendEditorInstance: () => ({}),
    onEditorMessage: sdk.onMessage
  },
  CoreEditorActionType: { EditorReady: 'editor-ready' }
}))

it('preserves native link action intent and selection while leaving unrelated messages to CoreBridge', () => {
  const onLinkAction = vi.fn()
  const bridge = createMobileEditorDocumentBridge([], onLinkAction)
  const editor = { getEditorState: () => ({}) } as unknown as EditorBridge
  const onEditorMessage = bridge.extensions.at(-1)?.onEditorMessage

  expect(
    onEditorMessage?.(
      {
        type: 'action',
        payload: {
          type: 'mobile-open-link',
          payload: {
            href: 'https://example.com',
            intent: 'menu',
            label: 'Example',
            selection: { from: 4, to: 11 }
          }
        }
      },
      editor
    )
  ).toBe(true)
  expect(onLinkAction).toHaveBeenCalledWith({
    href: 'https://example.com',
    intent: 'menu',
    label: 'Example',
    selection: { from: 4, to: 11 }
  })

  onEditorMessage?.({ type: 'unrelated', payload: null }, editor)
  expect(sdk.onMessage).toHaveBeenLastCalledWith({ type: 'unrelated', payload: null }, editor)
})
