import { useCallback, useState } from 'react'
import { mobileDocumentBody } from '../../workspace/mobileDocumentContent'
import type {
  MobileWysiwygMarkdownEditorProps,
  NativeTentapEditorSurfaceProps,
  NativeWysiwygExternalLinkSheetState,
  NativeWysiwygPickerState
} from './MobileNativeEditor.types'
import type { NativeMobileWysiwygLinkAction } from './MobileWysiwygDocumentReads.native'
import { nativeWysiwygInitialExternalLinkValue } from './MobileWysiwygExternalLinkSheetModel'
import { showMobileWysiwygLinkMenu } from './MobileWysiwygLinkMenu.native'
import type { NativeWysiwygInlineAutocomplete } from './MobileWysiwygWikilinkBridgeModel'
import {
  nativeWysiwygEditorSelection,
  nativeWysiwygEditorState
} from './mobileNativeEditorOperations'
import {
  initialNativeEditorContent,
  useNativeTentapEditorBridge
} from './useMobileNativeEditorRuntime'
import type { NativeEditorRecoveryHandlers } from './useNativeEditorRecovery'

type Options = MobileWysiwygMarkdownEditorProps & NativeEditorRecoveryHandlers
type Surface = NativeTentapEditorSurfaceProps & NativeEditorRecoveryHandlers

export function useNativeEditorSurfaceSession(props: Options): Surface {
  const picker = useNativeWikilinkPickerState()
  const { onOpenLinkedWikilinkPicker } = picker
  const [externalLinkState, setExternalLinkState] =
    useState<NativeWysiwygExternalLinkSheetState | null>(null)
  const onOpenLinkMenu = useCallback(
    (action: NativeMobileWysiwygLinkAction, openLink: (href: string) => void) => {
      showMobileWysiwygLinkMenu(action, {
        onOpen: () => openLink(action.href),
        onEdit: link =>
          setExternalLinkState({
            initialUrl: link.href,
            initialLabel: link.label,
            selection: link.selection
          }),
        onChangeTarget: link => onOpenLinkedWikilinkPicker(link.href, link.selection)
      })
    },
    [onOpenLinkedWikilinkPicker]
  )
  const bridge = useNativeTentapEditorBridge({
    ...props,
    initialDocumentContent: initialNativeEditorContent(props),
    onInitialContentSyncFailure: () => props.onProcessLoss('initialContentSyncFailed'),
    onInlineAutocomplete: picker.onInlineAutocomplete,
    onOpenLinkMenu
  })
  const externalLink = useNativeExternalLinkState(
    bridge.editor,
    externalLinkState,
    setExternalLinkState
  )
  return {
    ...props,
    ...bridge,
    ...picker,
    ...externalLink,
    previewMarkdown: mobileDocumentBody(initialNativeEditorContent(props)),
    sourceNote: props.note,
    onProcessLoss: reason => {
      bridge.retireEditor()
      props.onProcessLoss(reason)
    }
  }
}

function useNativeWikilinkPickerState() {
  const [pickerState, setPickerState] = useState<NativeWysiwygPickerState | null>(null)
  const onInlineAutocomplete = useCallback((match: NativeWysiwygInlineAutocomplete | null) => {
    setPickerState(current => inlineAutocompletePickerState(current, match))
  }, [])
  const onOpenToolbarWikilinkPicker = useCallback(() => {
    setPickerState({ kind: 'wikilink', query: '', source: 'toolbar' })
  }, [])
  const onCloseWikilinkPicker = useCallback(() => {
    setPickerState(null)
  }, [])
  const onOpenLinkedWikilinkPicker = useCallback(
    (href: string, replacementRange?: { from: number; to: number }) => {
      const encodedTarget = href.slice('tolaria://wikilink/'.length)
      let query = ''
      try {
        query = decodeURIComponent(encodedTarget)
      } catch {
        return
      }
      setPickerState({
        kind: 'wikilink',
        query,
        replacementRange,
        source: 'toolbar'
      })
    },
    []
  )
  return {
    pickerState,
    onInlineAutocomplete,
    onOpenToolbarWikilinkPicker,
    onOpenLinkedWikilinkPicker,
    onCloseWikilinkPicker
  }
}

function useNativeExternalLinkState(
  editor: NativeTentapEditorSurfaceProps['editor'],
  externalLinkState: NativeWysiwygExternalLinkSheetState | null,
  setExternalLinkState: (state: NativeWysiwygExternalLinkSheetState | null) => void
) {
  const onOpenExternalLinkSheet = useCallback(() => {
    setExternalLinkState({
      initialUrl: nativeWysiwygInitialExternalLinkValue(nativeWysiwygEditorState(editor)),
      selection: nativeWysiwygEditorSelection(editor)
    })
  }, [editor, setExternalLinkState])
  const onCloseExternalLinkSheet = useCallback(() => {
    setExternalLinkState(null)
  }, [setExternalLinkState])
  return {
    externalLinkState,
    onOpenExternalLinkSheet,
    onCloseExternalLinkSheet
  }
}

function inlineAutocompletePickerState(
  current: NativeWysiwygPickerState | null,
  match: NativeWysiwygInlineAutocomplete | null
): NativeWysiwygPickerState | null {
  if (current?.source === 'toolbar') return current
  if (!match) return current?.source === 'inline' ? null : current
  return {
    kind: match.kind,
    query: match.query,
    replacementRange: match.range,
    source: 'inline'
  }
}
