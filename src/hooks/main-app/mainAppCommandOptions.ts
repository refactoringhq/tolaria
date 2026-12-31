import { createNoteCommandHandler } from '../../components/note-list/noteListCreate'
import type { useAppCommands } from '../useAppCommands'
import type { MainAppEditorState } from './useMainAppEditorState'

type AppCommandOptions = Parameters<typeof useAppCommands>[0]
type OpenNote = Pick<AppCommandOptions, 'activeTabPath' | 'activeTabPathRef'>

/** Commands leave the open note alone while a deleted one stands before it (TOL-642). */
const NO_OPEN_NOTE: OpenNote = { activeTabPath: null, activeTabPathRef: { current: null } }

function openNoteOptions({ notes }: MainAppEditorState, deletedNoteShown: boolean): OpenNote {
  if (deletedNoteShown) return NO_OPEN_NOTE
  return { activeTabPath: notes.activeTabPath, activeTabPathRef: notes.activeTabPathRef }
}

function navigationCommandOptions(ctx: MainAppEditorState) {
  const { dialogs } = ctx
  return {
    entries: ctx.visibleEntries,
    visibleNotesRef: ctx.visibleNotesRef,
    multiSelectionCommandRef: ctx.multiSelectionCommandRef,
    modifiedCount: ctx.gitModifiedCount,
    activeNoteModified: ctx.activeNoteModified,
    selection: ctx.effectiveSelection,
    onQuickOpen: dialogs.openQuickOpen, onCommandPalette: dialogs.openCommandPalette,
    onSearch: dialogs.openSearch,
  }
}

function noteCommandOptions(ctx: MainAppEditorState) {
  const { notes, entryActions, commitFlow } = ctx
  return {
    onCreateNote: createNoteCommandHandler(ctx.createNoteInPinnedView, ctx.effectiveSelection),
    onCreateNoteOfType: notes.handleCreateNoteImmediate,
    onSave: ctx.appSave.handleSave,
    onUndo: ctx.undoCommand,
    onRedo: ctx.redoCommand,
    canUndo: notes.canUndo,
    canRedo: notes.canRedo,
    undoLabel: notes.undoLabel,
    redoLabel: notes.redoLabel,
    onOpenSettings: ctx.handleOpenSettings,
    onOpenFeedback: ctx.openFeedback,
    onOpenDocs: ctx.openDocs,
    onOpenDiscord: () => ctx.openDiscord('native_menu'),
    onOpenWorkspacePicker: ctx.handleOpenWorkspacePicker,
    onSyncNow: ctx.sidebarSync.handleSyncNow,
    onDeleteNote: ctx.deleteActions.handleDeleteNote,
    onArchiveNote: entryActions.handleArchiveNote, onUnarchiveNote: entryActions.handleUnarchiveNote,
    onCommitPush: ctx.handleCommitPush,
    onGenerateCommitMessage: commitFlow.openCommitDialogWithGeneratedMessage,
    gitRepositories: ctx.gitRepositories,
    gitFeaturesEnabled: ctx.gitFeaturesEnabled,
    isGitVault: ctx.isGitVault,
    onInitializeGit: ctx.gitSetup.openGitSetupDialog,
    onPull: ctx.handlePullSelectedRepository,
    onPullRepository: ctx.handlePullRepository,
    onResolveConflicts: ctx.conflictFlow.handleOpenConflictResolver,
  }
}

function layoutCommandOptions(ctx: MainAppEditorState) {
  const { viewOrdering, zoom, folderActions, fileActions, notes } = ctx
  return {
    onSetViewMode: ctx.handleSetViewMode,
    onToggleInspector: ctx.handleToggleInspector,
    noteWidth: ctx.activeNoteWidth,
    defaultNoteWidth: ctx.defaultNoteWidth,
    onSetNoteWidth: ctx.handleSetActiveNoteWidth,
    onSetDefaultNoteWidth: ctx.handleSetDefaultNoteWidth,
    selectedViewName: viewOrdering.selectedViewName,
    onMoveSelectedViewUp: viewOrdering.onMoveSelectedViewUp,
    onMoveSelectedViewDown: viewOrdering.onMoveSelectedViewDown,
    canMoveSelectedViewUp: viewOrdering.canMoveSelectedViewUp,
    canMoveSelectedViewDown: viewOrdering.canMoveSelectedViewDown,
    onZoomIn: zoom.zoomIn, onZoomOut: zoom.zoomOut, onZoomReset: zoom.zoomReset,
    zoomLevel: zoom.zoomLevel,
    onSelect: ctx.handleSetSelection,
    onRenameFolder: folderActions.renameSelectedFolder,
    onDeleteFolder: folderActions.deleteSelectedFolder,
    onRevealSelectedFolder: fileActions.revealSelectedFolder,
    onCopySelectedFolderPath: fileActions.copySelectedFolderPath,
    showInbox: ctx.explicitOrganizationEnabled,
    onReplaceActiveTab: notes.handleReplaceActiveTab,
    onSelectNote: notes.handleSelectNote,
    onGoBack: ctx.handleGoBack, onGoForward: ctx.handleGoForward,
    canGoBack: ctx.canGoBack, canGoForward: ctx.canGoForward,
    onCreateType: ctx.dialogs.openCreateType,
  }
}

function vaultCommandOptions(ctx: MainAppEditorState) {
  const { vaultSwitcher, mcpSetupDialog } = ctx
  return {
    onRemoveActiveVault: ctx.removeActiveVaultCommand,
    onRestoreGettingStarted: ctx.cloneGettingStartedVault,
    isGettingStartedHidden: vaultSwitcher.isGettingStartedHidden,
    vaultCount: vaultSwitcher.allVaults.length,
    locale: ctx.appLocale,
    systemLocale: ctx.systemLocale,
    selectedUiLanguage: ctx.selectedUiLanguage,
    onSetUiLanguage: ctx.handleSetUiLanguage,
    onSetThemeMode: ctx.handleSetThemeMode,
    mcpStatus: mcpSetupDialog.status,
    onReloadVault: ctx.handleManualVaultReload,
  }
}

/** What only the desktop can do. The palette leaves out commands without a handler. */
function desktopCommandOptions(ctx: MainAppEditorState) {
  const { platformCapabilities, vaultSwitcher, mcpSetupDialog } = ctx
  return {
    ...(platformCapabilities.localVaults && {
      onOpenVault: vaultSwitcher.handleOpenLocalFolder,
      onCreateEmptyVault: vaultSwitcher.handleCreateEmptyVault,
      onRepairVault: ctx.handleRepairVault,
    }),
    ...(platformCapabilities.mcp && { onInstallMcp: mcpSetupDialog.openDialog }),
    ...(platformCapabilities.updater && { onCheckForUpdates: ctx.handleCheckForUpdates }),
  }
}

function activeNoteCommandOptions(ctx: MainAppEditorState) {
  const { fileActions, entryActions } = ctx
  return {
    onSetNoteIcon: ctx.handleSetNoteIconCommand,
    onRemoveNoteIcon: ctx.handleRemoveNoteIconCommand,
    onChangeNoteType: ctx.changeNoteTypeCommand,
    onMoveNoteToFolder: ctx.moveNoteToFolderCommand,
    canMoveNoteToFolder: ctx.noteRetargetingUi.canMoveActiveNoteToFolder,
    activeNoteHasIcon: ctx.activeNoteHasIcon,
    noteListFilter: ctx.noteListFilter,
    onSetNoteListFilter: ctx.setNoteListFilter,
    onOpenInNewWindow: ctx.handleOpenInNewWindow,
    onRevealActiveFile: fileActions.revealFile,
    onCopyActiveFilePath: fileActions.copyFilePath,
    onCopyActiveDeepLink: ctx.deepLinks.copyPathDeepLink,
    onOpenActiveFileExternal: fileActions.openExternalFile,
    onToggleFavorite: entryActions.handleToggleFavorite,
    onToggleOrganized: ctx.toggleOrganizedCommand,
    onCustomizeNoteListColumns: ctx.handleCustomizeNoteListColumns,
    canCustomizeNoteListColumns: ctx.canCustomizeNoteListColumns,
    noteListColumnsLabel: ctx.noteListColumnsLabel,
    onRestoreDeletedNote: ctx.restoreDeletedNoteCommand,
    canRestoreDeletedNote: !!ctx.restoreDeletedNoteCommand,
  }
}

/** Assembles the command registry options in the same key order App.tsx used inline. */
export function mainAppCommandOptions(ctx: MainAppEditorState, deletedNoteShown: boolean): AppCommandOptions {
  return {
    ...openNoteOptions(ctx, deletedNoteShown),
    ...navigationCommandOptions(ctx),
    ...ctx.editorCommands,
    ...noteCommandOptions(ctx),
    ...layoutCommandOptions(ctx),
    ...ctx.commandAiActions,
    ...vaultCommandOptions(ctx),
    ...desktopCommandOptions(ctx),
    ...activeNoteCommandOptions(ctx),
  }
}
