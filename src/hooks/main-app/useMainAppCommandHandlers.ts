import { useCallback, useMemo } from 'react'
import { canCustomizeColumnsForSelection, runNativeTextHistoryCommand } from '../../utils/appOrchestration'
import { hasNoteIconValue } from '../../utils/noteIcon'
import { useAppCommandAiActions } from '../useAppCommandAiActions'
import { useDeletedNotesOpener } from '../useDeletedNotesOpener'
import { useInboxOrganizeAdvance } from '../useInboxOrganizeAdvance'
import type { MainAppRetargeting } from './useMainAppWindow'

export type MainAppCommandHandlers = ReturnType<typeof useMainAppCommandHandlers>

function useRetargetingCommands({ noteRetargetingUi }: MainAppRetargeting) {
  const changeNoteTypeCommand = useMemo(
    () => noteRetargetingUi.canChangeActiveNoteType ? noteRetargetingUi.openChangeNoteTypeDialog : undefined,
    [noteRetargetingUi.canChangeActiveNoteType, noteRetargetingUi.openChangeNoteTypeDialog],
  )
  const moveNoteToFolderCommand = useMemo(
    () => noteRetargetingUi.canMoveActiveNoteToFolder ? noteRetargetingUi.openMoveNoteToFolderDialog : undefined,
    [noteRetargetingUi.canMoveActiveNoteToFolder, noteRetargetingUi.openMoveNoteToFolderDialog],
  )
  return { changeNoteTypeCommand, moveNoteToFolderCommand }
}

function useOrganizeCommands(ctx: MainAppRetargeting) {
  const { notes, effectiveSelection, explicitOrganizationEnabled } = ctx
  const handleToggleOrganizedWithInboxAdvance = useInboxOrganizeAdvance({
    activeTabPath: notes.activeTabPath,
    activeTabPathRef: notes.activeTabPathRef,
    autoAdvanceEnabled: ctx.settings.auto_advance_inbox_after_organize === true,
    entries: ctx.visibleEntries,
    onSelectNote: notes.handleSelectNote,
    onToggleOrganized: ctx.entryActions.handleToggleOrganized,
    requestedActiveTabPathRef: notes.requestedActiveTabPathRef,
    selection: effectiveSelection,
    visibleNotesRef: ctx.visibleNotesRef,
  })
  const toggleOrganizedCommand = explicitOrganizationEnabled ? handleToggleOrganizedWithInboxAdvance : undefined
  const canCustomizeNoteListColumns = useMemo(() => (
    canCustomizeColumnsForSelection(effectiveSelection, explicitOrganizationEnabled)
  ), [effectiveSelection, explicitOrganizationEnabled])
  return { toggleOrganizedCommand, canCustomizeNoteListColumns }
}

/** Brings back the deleted file shown as a change, or opens the list of deleted notes where there is one (TOL-642). */
function useDeletedNoteCommands(ctx: MainAppRetargeting) {
  const { activeDeletedFile, handleDiscardFile } = ctx
  const openDeletedNotes = useDeletedNotesOpener(ctx)
  const restoreShownFile = useMemo(() => {
    if (!activeDeletedFile) return undefined
    return () => {
      void handleDiscardFile(activeDeletedFile.relativePath)
    }
  }, [activeDeletedFile, handleDiscardFile])
  return { openDeletedNotes, restoreDeletedNoteCommand: openDeletedNotes ?? restoreShownFile }
}

function useManualVaultReload({ vault, setToastMessage }: MainAppRetargeting) {
  const reloadVaultForCommand = vault.reloadVault
  return useCallback(async () => {
    const entries = await reloadVaultForCommand()
    setToastMessage(`Vault reloaded (${entries.length} ${entries.length === 1 ? 'entry' : 'entries'})`)
    return entries
  }, [reloadVaultForCommand, setToastMessage])
}

function useHistoryCommands({ notes }: MainAppRetargeting) {
  const undoCommand = useCallback(() => {
    if (runNativeTextHistoryCommand('undo')) return
    void notes.handleUndo()
  }, [notes])
  const redoCommand = useCallback(() => {
    if (runNativeTextHistoryCommand('redo')) return
    void notes.handleRedo()
  }, [notes])
  return { undoCommand, redoCommand }
}

export function useMainAppCommandHandlers(ctx: MainAppRetargeting) {
  const { vaultSwitcher, restoreVaultAiGuidance, notes, vault } = ctx
  const removeActiveVaultCommand = useCallback(() => {
    vaultSwitcher.removeVault(vaultSwitcher.vaultPath)
  }, [vaultSwitcher])
  const restoreVaultAiGuidanceCommand = useCallback(() => {
    void restoreVaultAiGuidance()
  }, [restoreVaultAiGuidance])
  const retargetingCommands = useRetargetingCommands(ctx)
  const activeNoteHasIcon = useMemo(() => {
    const entry = vault.entries.find((candidate) => candidate.path === notes.activeTabPath)
    return hasNoteIconValue(entry?.icon)
  }, [notes.activeTabPath, vault.entries])
  const organizeCommands = useOrganizeCommands(ctx)
  const deletedNoteCommands = useDeletedNoteCommands(ctx)
  const handleManualVaultReload = useManualVaultReload(ctx)
  return {
    ...ctx, ...retargetingCommands, ...organizeCommands, ...deletedNoteCommands,
    removeActiveVaultCommand, restoreVaultAiGuidanceCommand, activeNoteHasIcon, handleManualVaultReload,
  }
}

export function useMainAppCommandAiActions(ctx: MainAppCommandHandlers) {
  const commandAiActions = useAppCommandAiActions(
    ctx.aiFeaturesEnabled,
    ctx.dialogs,
    ctx.aiAgentsStatus,
    ctx.vaultAiGuidanceStatus,
    ctx.restoreVaultAiGuidanceCommand,
    ctx.aiAgentPreferences,
  )
  const historyCommands = useHistoryCommands(ctx)
  return { commandAiActions, ...historyCommands }
}
