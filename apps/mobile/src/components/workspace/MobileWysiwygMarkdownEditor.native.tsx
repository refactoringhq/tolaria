import { RichText } from '@10play/tentap-editor'
import { createElement, useCallback, useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import { probeProps } from '../../qa/mobileLayoutProbe'
import { MobileKeyboardAvoidingView } from '../../ui/MobileKeyboardAvoidingView'
import type { MobileMetrics } from '../../ui/mobileMetrics'
import type { MobileColors } from '../../ui/theme/mobilePalette'
import { useMobileStyles } from '../../ui/theme/useMobileTheme'
import type { MobileNote, MobileTypeDefinitions } from '../../workspace/mobileWorkspaceModel'
import type {
  MobileWysiwygMarkdownEditorProps,
  NativeTentapEditorSurfaceActionProps,
  NativeTentapEditorSurfaceActions,
  NativeTentapEditorSurfaceProps,
  NativeWysiwygExternalLinkSheetState,
  NativeWysiwygPickerState
} from './MobileNativeEditor.types'
import { MobileWysiwygExternalLinkSheet } from './MobileWysiwygExternalLinkSheet'
import { MobileWysiwygFind } from './MobileWysiwygFind.native'
import {
  applyNativeWysiwygFormat,
  isNativeWysiwygMarkdownBlockAction,
  type NativeWysiwygCommandBridge,
  nativeWysiwygFormattingActions
} from './MobileWysiwygFormatCommands'
import { MobileWysiwygFormattingToolbar } from './MobileWysiwygFormattingToolbar.native'
import { MobileWysiwygSlashMenu } from './MobileWysiwygSlashMenu.native'
import type {
  NativeWysiwygPlainTextPayload,
  NativeWysiwygWikilinkPayload
} from './MobileWysiwygWikilinkBridgeModel'
import { MobileWysiwygWikilinkPicker } from './MobileWysiwygWikilinkPicker'
import { useMobileEditorFileSource } from './mobileEditorFileSource.native'
import {
  applyNativeWysiwygExternalLink,
  insertClipboardPlainText,
  insertImportedAttachment
} from './mobileNativeEditorOperations'
import { createNativeEditorWebViewProps } from './mobileNativeEditorWebViewProps.native'
import { NativeEditorSession } from './native/NativeEditorSession.native'
import {
  type NativeEditorRecoveryHandlers,
  useNativeEditorRecovery
} from './useNativeEditorRecovery'
import { useRegisteredNativeSurfaceActions } from './useRegisteredNativeSurfaceActions.native'

type SurfaceProps = NativeTentapEditorSurfaceProps & NativeEditorRecoveryHandlers

export function MobileWysiwygMarkdownEditor(props: MobileWysiwygMarkdownEditorProps) {
  const recovery = useNativeEditorRecovery()
  return createElement(NativeEditorSession, {
    ...props,
    key: recovery.generation,
    onProcessLoss: recovery.onProcessLoss,
    EditorSurface: EditorSurfaceSession
  })
}

type SurfaceSessionProps = SurfaceProps & { appearance: { css: string } }

function EditorSurfaceSession(props: SurfaceSessionProps) {
  const { nativeEditorStyles } = useMobileStyles(createThemeStyles)
  const fileSource = useMobileEditorFileSource(
    props.vaultRootUri,
    props.previewMarkdown,
    props.appearance
  )
  const onEditorBodyReady = props.onEditorBodyReady
  useEffect(() => {
    if (fileSource.ready) onEditorBodyReady?.()
  }, [fileSource.ready, onEditorBodyReady])
  const actions = useRegisteredNativeSurfaceActions(
    props,
    fileSource,
    useNativeTentapEditorSurfaceActions
  )
  return createElement(
    MobileKeyboardAvoidingView,
    {
      ...probeProps(props.layoutProbe, 'editor.wysiwyg.form'),
      style: nativeEditorStyles.container,
      testID: 'editor-wysiwyg-form',
      onTouchStart: props.activateEditorChanges
    },
    createElement(NativeEditorInput, { ...props, fileSource }),
    createElement(NativeEditorControls, { ...props, actions })
  )
}

export type NativeEditorInputProps = Pick<
  SurfaceProps,
  | 'activateEditorChanges'
  | 'editor'
  | 'injectEditorCss'
  | 'layoutProbe'
  | 'onProcessLoss'
  | 'onRegisterEditorCommands'
> & { fileSource: ReturnType<typeof useMobileEditorFileSource> }

export type NativeEditorStyle = ReturnType<
  typeof createThemeStyles
>['nativeEditorStyles']['richText']

function NativeEditorInput(props: NativeEditorInputProps) {
  return (
    <>
      <MobileWysiwygFind
        editor={props.editor}
        register={props.onRegisterEditorCommands}
        onBeforeReplace={props.activateEditorChanges}
      />
      <NativeEditorWebView {...props} />
      <MobileWysiwygSlashMenu editor={props.editor} />
    </>
  )
}

function NativeEditorWebView(props: NativeEditorInputProps) {
  const { nativeEditorStyles } = useMobileStyles(createThemeStyles)
  if (!props.fileSource.ready) return null

  return <RichText {...createNativeEditorWebViewProps(props, nativeEditorStyles.richText)} />
}

type NativeEditorControlsProps = Pick<
  SurfaceProps,
  | 'editor'
  | 'layoutProbe'
  | 'notes'
  | 'pickerState'
  | 'sourceNote'
  | 'typeDefinitions'
  | 'externalLinkState'
  | 'onCloseWikilinkPicker'
  | 'onCloseExternalLinkSheet'
> & { actions: NativeTentapEditorSurfaceActions }

function NativeEditorControls(props: NativeEditorControlsProps) {
  return (
    <>
      <NativeEditorToolbar
        editor={props.editor}
        layoutProbe={props.layoutProbe}
        onFormat={props.actions.handleFormat}
      />
      <NativeEditorOverlays {...props} />
    </>
  )
}

type ToolbarProps = Pick<SurfaceProps, 'editor' | 'layoutProbe'> & {
  onFormat: NativeTentapEditorSurfaceActions['handleFormat']
}
function NativeEditorToolbar(props: ToolbarProps) {
  const { nativeEditorStyles } = useMobileStyles(createThemeStyles)
  return (
    <View
      {...probeProps(props.layoutProbe, 'editor.wysiwyg.toolbarHost')}
      style={nativeEditorStyles.toolbarHost}
    >
      <MobileWysiwygFormattingToolbar
        editor={props.editor}
        actions={nativeWysiwygFormattingActions}
        layoutProbe={props.layoutProbe}
        metricId='editor.wysiwyg.toolbar'
        onFormat={props.onFormat}
      />
    </View>
  )
}

type NativeEditorOverlaysProps = Pick<
  SurfaceProps,
  | 'notes'
  | 'pickerState'
  | 'sourceNote'
  | 'typeDefinitions'
  | 'externalLinkState'
  | 'onCloseWikilinkPicker'
  | 'onCloseExternalLinkSheet'
> & { actions: NativeTentapEditorSurfaceActions }

function NativeEditorOverlays(props: NativeEditorOverlaysProps) {
  return (
    <>
      <NativeWysiwygPickerOverlay
        actions={props.actions}
        notes={props.notes}
        pickerState={props.pickerState}
        sourceNote={props.sourceNote}
        typeDefinitions={props.typeDefinitions}
        onClose={props.onCloseWikilinkPicker}
      />
      <NativeWysiwygExternalLinkOverlay
        actions={props.actions}
        externalLinkState={props.externalLinkState}
        onClose={props.onCloseExternalLinkSheet}
      />
    </>
  )
}

function useNativeTentapEditorSurfaceActions(
  props: NativeTentapEditorSurfaceActionProps
): NativeTentapEditorSurfaceActions {
  const {
    editor,
    insertAttachment,
    insertMarkdownBlock,
    insertPlainText,
    onImportAttachment,
    onOpenExternalLinkSheet,
    onOpenToolbarWikilinkPicker
  } = props
  const handleFormat = useNativeWysiwygToolbarHandler({
    editor,
    insertAttachment,
    insertMarkdownBlock,
    insertPlainText,
    onImportAttachment,
    onOpenExternalLinkSheet,
    onOpenToolbarWikilinkPicker
  })
  const handlePastePlainText = useCallback(() => {
    void handleFormat('pastePlainText')
  }, [handleFormat])
  const pickerActions = useNativeWikilinkPickerActions(props)
  const externalLinkActions = useNativeExternalLinkActions(props)

  return {
    ...externalLinkActions,
    handleFormat,
    ...pickerActions,
    handlePastePlainText
  }
}

function useNativeWikilinkPickerActions(
  props: Pick<
    NativeTentapEditorSurfaceActionProps,
    'insertPlainText' | 'insertWikilink' | 'onCloseWikilinkPicker' | 'pickerState'
  >
) {
  const { insertPlainText, insertWikilink, onCloseWikilinkPicker, pickerState } = props
  const replacementRange = pickerState?.replacementRange
  const handleInsertWikilink = useCallback(
    (payload: NativeWysiwygWikilinkPayload) => {
      insertWikilink(payload, replacementRange)
      onCloseWikilinkPicker()
    },
    [insertWikilink, onCloseWikilinkPicker, replacementRange]
  )
  const handleInsertEmoji = useCallback(
    (payload: NativeWysiwygPlainTextPayload) => {
      insertPlainText(payload, replacementRange)
      onCloseWikilinkPicker()
    },
    [insertPlainText, onCloseWikilinkPicker, replacementRange]
  )
  return { handleInsertEmoji, handleInsertWikilink }
}

function useNativeExternalLinkActions(
  props: Pick<
    NativeTentapEditorSurfaceActionProps,
    'editor' | 'externalLinkState' | 'flushEditorDocument' | 'onCloseExternalLinkSheet'
  >
) {
  const { editor, externalLinkState, flushEditorDocument, onCloseExternalLinkSheet } = props
  const selection = externalLinkState?.selection
  const applyExternalLink = useCallback(
    (url: string | null, label?: string) => {
      applyNativeWysiwygExternalLink(editor, {
        url,
        flushEditorDocument,
        selection,
        label
      })
      onCloseExternalLinkSheet()
    },
    [editor, flushEditorDocument, onCloseExternalLinkSheet, selection]
  )
  const handleApplyExternalLink = useCallback(
    (url: string, label: string) => applyExternalLink(url, label),
    [applyExternalLink]
  )
  const handleRemoveExternalLink = useCallback(() => applyExternalLink(null), [applyExternalLink])
  return {
    handleApplyExternalLink,
    handleRemoveExternalLink
  }
}

function NativeWysiwygPickerOverlay({
  actions,
  notes,
  pickerState,
  sourceNote,
  typeDefinitions,
  onClose
}: {
  actions: NativeTentapEditorSurfaceActions
  notes: MobileNote[]
  pickerState: NativeWysiwygPickerState | null
  sourceNote: MobileNote
  typeDefinitions: MobileTypeDefinitions | null | undefined
  onClose: () => void
}) {
  if (!pickerState) return null

  return (
    <MobileWysiwygWikilinkPicker
      initialQuery={pickerState.query}
      key={wikilinkPickerKey(pickerState)}
      kind={pickerState.kind}
      notes={notes}
      sourceNote={sourceNote}
      typeDefinitions={typeDefinitions}
      onClose={onClose}
      onSelect={actions.handleInsertWikilink}
      onSelectEmoji={actions.handleInsertEmoji}
    />
  )
}

function NativeWysiwygExternalLinkOverlay({
  actions,
  externalLinkState,
  onClose
}: {
  actions: NativeTentapEditorSurfaceActions
  externalLinkState: NativeWysiwygExternalLinkSheetState | null
  onClose: () => void
}) {
  if (!externalLinkState) return null

  return (
    <MobileWysiwygExternalLinkSheet
      initialLabel={externalLinkState.initialLabel}
      initialUrl={externalLinkState.initialUrl}
      onApply={actions.handleApplyExternalLink}
      onClose={onClose}
      onRemove={actions.handleRemoveExternalLink}
    />
  )
}

function useNativeWysiwygToolbarHandler({
  editor,
  insertAttachment,
  insertMarkdownBlock,
  insertPlainText,
  onImportAttachment,
  onOpenExternalLinkSheet,
  onOpenToolbarWikilinkPicker
}: Pick<
  NativeTentapEditorSurfaceProps,
  | 'editor'
  | 'insertAttachment'
  | 'insertMarkdownBlock'
  | 'insertPlainText'
  | 'onImportAttachment'
  | 'onOpenExternalLinkSheet'
  | 'onOpenToolbarWikilinkPicker'
>) {
  return useCallback(
    async (action: Parameters<typeof applyNativeWysiwygFormat>[1]) => {
      if (action === 'attachment')
        return insertImportedAttachment(onImportAttachment, insertAttachment)
      if (action === 'link') return onOpenExternalLinkSheet()
      if (action === 'pastePlainText') return insertClipboardPlainText(insertPlainText)
      if (action === 'wikilink') return onOpenToolbarWikilinkPicker()
      if (isNativeWysiwygMarkdownBlockAction(action)) return insertMarkdownBlock({ action })

      applyNativeWysiwygFormat(editor as NativeWysiwygCommandBridge, action)
    },
    [
      editor,
      insertAttachment,
      insertMarkdownBlock,
      insertPlainText,
      onImportAttachment,
      onOpenExternalLinkSheet,
      onOpenToolbarWikilinkPicker
    ]
  )
}

function wikilinkPickerKey(state: NativeWysiwygPickerState): string {
  return [
    state.source,
    state.kind,
    state.query,
    state.replacementRange?.from ?? 'selection',
    state.replacementRange?.to ?? 'selection'
  ].join(':')
}

function createThemeStyles(mobileColors: MobileColors, metrics: MobileMetrics) {
  const { space: mobileSpace } = metrics
  const nativeEditorStyles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: mobileColors.editor
    },
    richText: {
      flex: 1,
      backgroundColor: mobileColors.editor
    },
    toolbarHost: {
      backgroundColor: mobileColors.editor,
      borderTopColor: mobileColors.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      paddingHorizontal: mobileSpace.md
    }
  })
  return { mobileColors, nativeEditorStyles }
}
