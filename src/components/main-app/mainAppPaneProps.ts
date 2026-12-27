import type { ComponentProps, ReactNode } from 'react'
import type { MainAppContext } from '../../hooks/main-app/useMainAppPublishedContext'
import { pulsePathsForScope } from '../../utils/pinnedViewScope'
import type { AppWorkspacePanes } from '../AppWorkspacePanes'

type PanesProps = ComponentProps<typeof AppWorkspacePanes>

function sidebarNavigationProps(ctx: MainAppContext) {
  const { pinnedSavedView, entryActions, dialogs } = ctx
  return {
    entries: pinnedSavedView.scopedEntries,
    typeDefinitions: ctx.visibleEntries.filter((entry) => entry.isA === 'Type'),
    isPinnedView: pinnedSavedView.isPinned,
    folders: ctx.sidebarFolders,
    views: ctx.viewOrdering.orderedViews,
    pinnedView: pinnedSavedView.pinnedView,
    onPinView: pinnedSavedView.pinView,
    onUnpinView: pinnedSavedView.unpinView,
    favoriteEntries: ctx.visibleEntries,
    pinnedFavorite: pinnedSavedView.pinnedFavorite,
    onPinFavorite: pinnedSavedView.pinFavorite,
    selection: ctx.effectiveSelection,
    onSelect: ctx.handleSetSelection,
    onSelectNote: ctx.notes.handleSelectNote,
    onSelectFavorite: ctx.handleOpenFavorite,
    onReorderFavorites: entryActions.handleReorderFavorites,
    onCreateType: ctx.createNoteInPinnedView,
    onCreateNewType: dialogs.openCreateType,
    onCustomizeType: entryActions.handleCustomizeType,
    onUpdateTypeTemplate: entryActions.handleUpdateTypeTemplate,
    onReorderSections: entryActions.handleReorderSections,
    onRenameSection: entryActions.handleRenameSection,
    onDeleteType: ctx.handleDeleteType,
    onToggleTypeVisibility: entryActions.handleToggleTypeVisibility,
  }
}

function sidebarStructureProps(ctx: MainAppContext) {
  const { folderActions, noteRetargetingUi } = ctx
  return {
    onCreateFolder: ctx.handleCreateFolder,
    onRenameFolder: folderActions.renameFolder,
    onDeleteFolder: folderActions.requestDeleteFolder,
    folderFileActions: ctx.fileActions.folderActions,
    renamingFolderPath: folderActions.renamingFolderPath,
    onStartRenameFolder: folderActions.startFolderRename,
    onCancelRenameFolder: folderActions.cancelFolderRename,
    onCanDropNoteOnFolder: noteRetargetingUi.canDropNoteOnFolder,
    onMoveNoteToFolder: noteRetargetingUi.moveIntoFolder,
    onCreateView: ctx.dialogs.openCreateView,
    onEditView: ctx.handleEditView,
    onDeleteView: ctx.handleDeleteView,
    onUpdateViewDefinition: ctx.handleSidebarUpdateViewDefinition,
    onReorderViews: ctx.viewOrdering.onReorderViews,
    showInbox: ctx.explicitOrganizationEnabled,
    inboxCount: ctx.sidebarInboxCount,
    allNotesFileVisibility: ctx.allNotesFileVisibility,
    onCollapse: ctx.handleCollapseSidebar,
    onGoBack: ctx.handleGoBack,
    onGoForward: ctx.handleGoForward,
    canGoBack: ctx.canGoBack,
    canGoForward: ctx.canGoForward,
    locale: ctx.appLocale,
    loading: ctx.isVaultContentLoading,
    vaultRootPath: ctx.resolvedPath,
    workspaceOrder: ctx.vaultWorkspaceOrder,
  }
}

export function mainAppSidebarProps(
  ctx: MainAppContext,
  chrome: { workspaceHeader: ReactNode, utilities: ReactNode },
): PanesProps['sidebar'] {
  return {
    titleBar: !ctx.webShell,
    workspaceHeader: chrome.workspaceHeader,
    utilities: chrome.utilities,
    ...sidebarNavigationProps(ctx),
    ...sidebarStructureProps(ctx),
  }
}

function pulseProps(ctx: MainAppContext): PanesProps['list']['pulse'] {
  const { gitSurfaces, pinnedSavedView } = ctx
  return {
    vaultPath: gitSurfaces.historyRepositoryPath,
    onOpenNote: ctx.handlePulseOpenNote,
    refreshKey: ctx.gitHistoryRefreshKey,
    onExpandSidebar: () => ctx.handleSetViewMode('all'),
    repositories: ctx.gitRepositories,
    scopedNotePaths: pulsePathsForScope(pinnedSavedView.scopedEntries, pinnedSavedView.isPinned),
    selectedRepositoryPath: gitSurfaces.historyRepositoryPath,
    onRepositoryChange: gitSurfaces.setHistoryRepositoryPath,
    locale: ctx.appLocale,
  }
}

function noteListStateProps(ctx: MainAppContext) {
  const { gitSurfaces, notes } = ctx
  return {
    entries: ctx.noteListEntries,
    typeEntries: ctx.visibleEntries,
    selection: ctx.effectiveSelection,
    selectedNote: ctx.activeTabEntry,
    loading: ctx.isVaultContentLoading,
    noteListFilter: ctx.noteListFilter,
    onNoteListFilterChange: ctx.setNoteListFilter,
    inboxPeriod: ctx.inboxPeriod,
    modifiedFiles: ctx.scopedChangesModifiedFiles,
    modifiedFilesError: gitSurfaces.changesModifiedFilesError,
    gitRepositories: ctx.gitRepositories,
    selectedGitRepositoryPath: gitSurfaces.changesRepositoryPath,
    onGitRepositoryChange: gitSurfaces.setChangesRepositoryPath,
    getNoteStatus: ctx.vault.getNoteStatus,
    onSelectNote: notes.handleSelectNote,
    onReplaceActiveTab: ctx.handleReplaceActiveTabWithQueuedDiff,
    onEnterNeighborhood: ctx.handleEnterNeighborhood,
    onCreateNote: ctx.createNoteInPinnedView,
    onBulkOrganize: ctx.bulkActions.handleBulkOrganize,
    onBulkArchive: ctx.bulkActions.handleBulkArchive,
    onBulkDeletePermanently: ctx.deleteActions.handleBulkDeletePermanently,
    onUpdateTypeSort: notes.handleUpdateFrontmatter,
    onUpdateViewDefinition: ctx.handleUpdateViewDefinition,
    updateEntry: ctx.vault.updateEntry,
  }
}

function noteListActionProps(ctx: MainAppContext) {
  const { fileActions, entryActions, noteGitUrls } = ctx
  return {
    onOpenInNewWindow: ctx.handleOpenEntryInNewWindow,
    onRenameFilename: ctx.appSave.handleFilenameRename,
    onExportPdf: ctx.handleExportNotePdfFromList,
    onToggleFavorite: entryActions.handleToggleFavorite,
    onToggleOrganized: entryActions.handleToggleOrganized,
    onRevealFile: fileActions.revealFile,
    onCopyFilePath: fileActions.copyFilePath,
    canCopyGitUrl: noteGitUrls.canCopyEntryGitUrl,
    onCopyGitUrl: noteGitUrls.copyEntryGitUrl,
    onDiscardFile: ctx.handleDiscardFile,
    onOpenDeletedNote: ctx.handleOpenDeletedNote,
    onUpdateAllNotesNoteListProperties: ctx.handleUpdateAllNotesNoteListProperties,
    onUpdateInboxNoteListProperties: ctx.handleUpdateInboxNoteListProperties,
    views: ctx.vault.views,
    vaultPath: ctx.resolvedPath,
    visibleNotesRef: ctx.visibleNotesRef,
    allNotesFileVisibility: ctx.allNotesFileVisibility,
    multiSelectionCommandRef: ctx.multiSelectionCommandRef,
    locale: ctx.appLocale,
  }
}

export function mainAppListProps(ctx: MainAppContext): PanesProps['list'] {
  return {
    visible: ctx.noteListVisible,
    sidebarVisible: ctx.sidebarVisible,
    isChangesSelection: ctx.isChangesSelection,
    explicitOrganizationEnabled: ctx.explicitOrganizationEnabled,
    vaultConfig: ctx.vaultConfig,
    pulse: pulseProps(ctx),
    notes: { ...noteListStateProps(ctx), ...noteListActionProps(ctx) },
  }
}

export function mainAppNoteActionsProps(ctx: MainAppContext): PanesProps['noteActions'] {
  const { entryActions, deleteActions } = ctx
  return {
    deleted: Boolean(ctx.activeDeletedFile),
    activeEntry: ctx.activeTabEntry,
    gitUrls: ctx.noteGitUrls,
    actions: {
      onChangeWorkspace: ctx.handleChangeWorkspace,
      onToggleFavorite: entryActions.handleToggleFavorite,
      onToggleOrganized: ctx.toggleOrganizedCommand,
      onEnterNeighborhood: ctx.handleEnterNeighborhood,
      onCopyDeepLink: ctx.deepLinks.copyEntryDeepLink,
      onDeleteNote: deleteActions.handleDeleteNote,
      onArchiveNote: entryActions.handleArchiveNote,
      onUnarchiveNote: entryActions.handleUnarchiveNote,
      onRenameFilename: ctx.appSave.handleFilenameRename,
    },
  }
}

export function mainAppAiProps(ctx: MainAppContext): PanesProps['ai'] {
  const { settings } = ctx
  return {
    enabled: ctx.aiFeaturesEnabled,
    statuses: ctx.aiAgentsStatus,
    defaultAgent: ctx.aiAgentPreferences.defaultAiAgent,
    defaultTarget: settings.default_ai_target,
    providers: settings.ai_model_providers,
    locale: ctx.appLocale,
    updateState: ctx.updateStatus.state,
    onOpen: ctx.handleToggleAiWorkspace,
  }
}
