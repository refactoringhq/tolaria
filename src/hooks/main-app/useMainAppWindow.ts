import { useCallback, useMemo, useRef } from 'react'
import { areAutomaticUpdateChecksEnabled } from '../../lib/automaticUpdateChecks'
import { normalizeReleaseChannel } from '../../lib/releaseChannel'
import type { RichEditorBlockTypeDefinition } from '../../utils/richEditorBlockTypes'
import { viewMatchesSelection } from '../../utils/viewIdentity'
import { useAppEditorCommands } from '../useAppNoteCommands'
import { useAppVaultMaintenance } from '../useAppVaultMaintenance'
import { useAppWindowControls } from '../useAppWindowControls'
import { useNeighborhoodEscape } from '../useNeighborhoodSelection'
import { useNoteRetargetingUi } from '../useNoteRetargetingUi'
import { useSavedViewOrdering } from '../useSavedViewOrdering'
import { restartApp, useUpdater } from '../useUpdater'
import type { MainAppEntryActions } from './useMainAppEntryActions'

export type MainAppWindow = ReturnType<typeof useMainAppWindow>
export type MainAppRetargeting = ReturnType<typeof useMainAppRetargeting>
type MainAppNoteRetargetingUi = ReturnType<typeof useMainAppNoteRetargetingUi>

function useCheckForUpdates(ctx: MainAppEntryActions) {
  const { settings, setToastMessage } = ctx
  const { status: updateStatus, actions: updateActions } = useUpdater(
    settings.release_channel,
    areAutomaticUpdateChecksEnabled(settings),
  )

  const handleCheckForUpdates = useCallback(async () => {
    if (updateStatus.state === 'downloading') return
    if (updateStatus.state === 'ready') {
      await restartApp()
      return
    }
    const result = await updateActions.checkForUpdates()
    if (result.kind === 'up-to-date') {
      const checkedChannel = normalizeReleaseChannel(settings.release_channel)
      setToastMessage(`No newer ${checkedChannel} update is available right now`)
    }
  }, [setToastMessage, settings.release_channel, updateActions, updateStatus.state])
  return { updateStatus, updateActions, handleCheckForUpdates }
}

export function useMainAppWindow(ctx: MainAppEntryActions) {
  const windowControls = useAppWindowControls({
    layout: ctx.layout,
    windowMode: Boolean(ctx.noteWindowParams),
  })
  const turnCurrentBlockIntoRef = useRef<((target: RichEditorBlockTypeDefinition) => void) | null>(null)
  const updates = useCheckForUpdates(ctx)

  const { handleRepairVault, restoreVaultAiGuidance } = useAppVaultMaintenance({
    resolvedPath: ctx.resolvedPath,
    reloadVault: ctx.vault.reloadVault,
    refreshVaultAiGuidance: ctx.refreshVaultAiGuidance,
    setToastMessage: ctx.setToastMessage,
  })
  return { ...ctx, ...windowControls, ...updates, turnCurrentBlockIntoRef, handleRepairVault, restoreVaultAiGuidance }
}

function useMainAppNoteRetargetingUi(ctx: MainAppWindow) {
  const { notes, vault } = ctx
  const activeCommandEntry = useMemo(() => {
    if (!notes.activeTabPath) return null
    return notes.tabs.find((tab) => tab.entry.path === notes.activeTabPath)?.entry
      ?? vault.entries.find((entry) => entry.path === notes.activeTabPath)
      ?? null
  }, [notes.activeTabPath, notes.tabs, vault.entries])
  const noteRetargetingUi = useNoteRetargetingUi({
    activeEntry: activeCommandEntry,
    activeNoteBlocked: !!ctx.activeDeletedFile,
    entries: ctx.visibleEntries,
    folders: vault.folders,
    selection: ctx.effectiveSelection,
    setSelection: ctx.handleSetSelection,
    setToastMessage: ctx.setToastMessage,
    vaultPath: ctx.resolvedPath,
    updateFrontmatter: notes.handleUpdateFrontmatter,
    moveNoteToFolder: notes.handleMoveNoteToFolder,
  })
  return { ...ctx, activeCommandEntry, noteRetargetingUi }
}

function shouldBlockNeighborhoodEscape({ dialogs, effectiveShowAIChat, noteRetargetingUi, showFeedback }: MainAppNoteRetargetingUi) {
  return [
    dialogs.showCreateTypeDialog,
    dialogs.showQuickOpen,
    dialogs.showCommandPalette,
    effectiveShowAIChat,
    dialogs.showSettings,
    dialogs.showCloneVault,
    dialogs.showSearch,
    dialogs.showConflictResolver,
    dialogs.showCreateViewDialog,
    noteRetargetingUi.isDialogOpen,
    showFeedback,
  ].some(Boolean)
}

function useNoteListColumnsLabel({ effectiveSelection, vault }: MainAppNoteRetargetingUi) {
  return useMemo(() => {
    if (effectiveSelection.kind === 'view') {
      const selectedView = vault.views.find((view) => viewMatchesSelection(view, effectiveSelection))
      return selectedView ? `Customize ${selectedView.definition.name} columns` : 'Customize View columns'
    }

    return effectiveSelection.kind === 'filter' && effectiveSelection.filter === 'all'
      ? 'Customize All Notes columns'
      : 'Customize Inbox columns'
  }, [effectiveSelection, vault.views])
}

function useMainAppViewOrdering(ctx: MainAppNoteRetargetingUi) {
  const { vault } = ctx
  const viewOrdering = useSavedViewOrdering({
    views: vault.views,
    selection: ctx.effectiveSelection,
    vaultPath: ctx.resolvedPath,
    reloadViews: vault.reloadViews,
    loadModifiedFiles: ctx.refreshGitModifiedFiles,
    onToast: ctx.setToastMessage,
    locale: ctx.appLocale,
  })
  const canReorderSavedViews = useMemo(() => (
    vault.views.every((view) => !view.rootPath)
  ), [vault.views])
  return { viewOrdering, canReorderSavedViews }
}

export function useMainAppRetargeting(ctx: MainAppWindow) {
  const retargeting = useMainAppNoteRetargetingUi(ctx)
  useNeighborhoodEscape({
    onBack: ctx.handleNeighborhoodHistoryBack,
    selectionRef: ctx.selectionRef,
    shouldBlockNeighborhoodEscape: shouldBlockNeighborhoodEscape(retargeting),
  })
  const noteListColumnsLabel = useNoteListColumnsLabel(retargeting)
  const ordering = useMainAppViewOrdering(retargeting)
  const editorCommands = useAppEditorCommands({
    activeEntry: retargeting.activeCommandEntry,
    activeNoteDeleted: !!ctx.activeDeletedFile,
    activeTabPath: ctx.notes.activeTabPath,
    diffToggleRef: ctx.diffToggleRef,
    findInNoteRef: ctx.findInNoteRef,
    pdfExportRef: ctx.pdfExportRef,
    rawToggleRef: ctx.rawToggleRef,
    tableOfContentsToggleRef: ctx.tableOfContentsToggleRef,
    turnCurrentBlockIntoRef: ctx.turnCurrentBlockIntoRef,
  })
  return { ...retargeting, ...ordering, noteListColumnsLabel, editorCommands }
}
