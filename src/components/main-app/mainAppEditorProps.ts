import type { ComponentProps, ReactNode } from 'react'
import type { MainAppContext } from '../../hooks/main-app/useMainAppPublishedContext'
import type { AppWorkspacePanes } from '../AppWorkspacePanes'
import { aiVaultPathsForRun } from '../../utils/workspaces'

type EditorProps = ComponentProps<typeof AppWorkspacePanes>['editor']

function editorDocumentProps(ctx: MainAppContext) {
  const { notes, layout, aiAgentPreferences } = ctx
  return {
    tabs: notes.tabs,
    activeTabPath: notes.activeTabPath,
    isVaultLoading: ctx.isVaultContentLoading,
    entries: ctx.visibleEntries,
    onNavigateWikilink: notes.handleNavigateWikilink,
    onLoadDiff: ctx.loadDiffForPath,
    onLoadDiffAtCommit: ctx.loadDiffAtCommitForPath,
    pendingCommitDiffRequest: ctx.pendingDiffRequest,
    onPendingCommitDiffHandled: ctx.handlePendingDiffHandled,
    getNoteStatus: ctx.vault.getNoteStatus,
    onCreateNote: ctx.createNoteInPinnedView,
    inspectorCollapsed: layout.inspectorCollapsed,
    onToggleInspector: ctx.handleToggleInspector,
    inspectorWidth: layout.inspectorWidth,
    defaultAiAgent: aiAgentPreferences.defaultAiAgent,
    defaultAiTarget: aiAgentPreferences.defaultAiTarget,
    defaultAiAgentReadiness: aiAgentPreferences.defaultAiAgentReadiness,
    defaultAiAgentReady: aiAgentPreferences.defaultAiAgentReady,
    onUnsupportedAiPaste: ctx.setToastMessage,
    onInspectorResize: layout.handleInspectorResize,
    inspectorEntry: ctx.activeTabEntry,
    inspectorContent: ctx.activeTabContent,
    gitHistory: ctx.gitHistory,
  }
}

function editorInspectorProps(ctx: MainAppContext, aiWorkspaceSurface: ReactNode) {
  const { notes, fileActions } = ctx
  return {
    onUpdateFrontmatter: notes.handleUpdateFrontmatter,
    onDeleteProperty: notes.handleDeleteProperty,
    onAddProperty: notes.handleAddProperty,
    onCreateMissingType: ctx.handleCreateMissingType,
    onCreateAndOpenNote: notes.handleCreateNoteForRelationship,
    onInitializeProperties: ctx.handleInitializeProperties,
    showAIChat: ctx.effectiveShowAIChat,
    aiWorkspaceSurface,
    vaultPath: ctx.activeEditorVaultPath,
    vaultPaths: aiVaultPathsForRun(ctx, ctx.activeEditorVaultPath),
    noteList: ctx.aiNoteList,
    noteListFilter: ctx.aiNoteListFilter,
    onRevealFile: fileActions.revealFile,
    onCopyFilePath: fileActions.copyFilePath,
    onOpenExternalFile: fileActions.openExternalFile,
    onContentChange: ctx.handleTrackedContentChange,
    onSave: ctx.handleTrackedSave,
    noteWidth: ctx.activeNoteWidth,
    onToggleNoteWidth: ctx.handleToggleNoteWidth,
  }
}

function editorWorkspaceProps(ctx: MainAppContext) {
  const { vaultBridge, conflictFlow } = ctx
  return {
    rawToggleRef: ctx.rawToggleRef,
    tableOfContentsToggleRef: ctx.tableOfContentsToggleRef,
    pdfExportRef: ctx.pdfExportRef,
    turnCurrentBlockIntoRef: ctx.turnCurrentBlockIntoRef,
    findInNoteRef: ctx.findInNoteRef,
    diffToggleRef: ctx.diffToggleRef,
    canGoBack: ctx.canGoBack,
    canGoForward: ctx.canGoForward,
    onGoBack: ctx.handleGoBack,
    onGoForward: ctx.handleGoForward,
    onFileCreated: vaultBridge.handleAgentFileCreated,
    onFileModified: vaultBridge.handleAgentFileModified,
    onVaultChanged: vaultBridge.handleAgentVaultChanged,
    workspaces: ctx.inspectorWorkspaces,
    isConflicted: conflictFlow.isConflicted,
    onKeepMine: conflictFlow.handleKeepMine,
    onKeepTheirs: conflictFlow.handleKeepTheirs,
    flushPendingEditorContentRef: ctx.flushPendingEditorContentRef,
    flushPendingRawContentRef: ctx.flushPendingRawContentRef,
    onToast: ctx.setToastMessage,
    platformCapabilities: ctx.platformCapabilities,
    vaultBackend: ctx.vaultBackend,
    locale: ctx.appLocale,
  }
}

export function mainAppEditorProps(ctx: MainAppContext, aiWorkspaceSurface: ReactNode): EditorProps {
  return {
    ...editorDocumentProps(ctx),
    ...editorInspectorProps(ctx, aiWorkspaceSurface),
    ...editorWorkspaceProps(ctx),
  }
}
