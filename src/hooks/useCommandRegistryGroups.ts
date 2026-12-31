import { useMemo } from 'react'
import type { SidebarSelection, VaultEntry } from '../types'
import type { CommandRegistryConfig } from './commandRegistryConfig'
import type { ImmediateCreateOptions } from './useNoteCreation'
import { buildNavigationCommands } from './commands/navigationCommands'
import { buildNoteCommands } from './commands/noteCommands'
import { buildGitCommands } from './commands/gitCommands'
import { buildViewCommands } from './commands/viewCommands'
import { buildSettingsCommands } from './commands/settingsCommands'
import { buildAiAgentCommands } from './commands/aiAgentCommands'
import { buildTypeCommands } from './commands/typeCommands'
import { buildFilterCommands } from './commands/filterCommands'
import { extractVaultTypes } from '../utils/vaultTypes'

function currentFolderCreateOptions(selection: SidebarSelection | undefined): ImmediateCreateOptions | undefined {
  if (selection?.kind !== 'folder') return undefined
  return {
    creationPath: 'folder_command_palette',
    folderPath: selection.path,
    vaultPath: selection.rootPath,
  }
}

function defaultNoteListColumnsLabel(selection: SidebarSelection | undefined): string {
  return selection?.kind === 'filter' && selection.filter === 'all'
    ? 'Customize All Notes columns'
    : 'Customize Inbox columns'
}

export function useActiveCommandEntry(config: CommandRegistryConfig): VaultEntry | undefined {
  const { activeTabPath, entries } = config
  const hasActiveNote = activeTabPath !== null
  return useMemo(
    () => (hasActiveNote ? entries.find(e => e.path === activeTabPath) : undefined),
    [entries, activeTabPath, hasActiveNote],
  )
}

export function useNavigationCommandGroup(config: CommandRegistryConfig) {
  const {
    onQuickOpen, onSelect, selection, onRenameFolder, onDeleteFolder,
    onRevealSelectedFolder, onCopySelectedFolderPath, gitFeaturesEnabled, showInbox,
    onGoBack, onGoForward, canGoBack, canGoForward,
  } = config
  return useMemo(() => buildNavigationCommands({
    onQuickOpen,
    onSelect,
    selection,
    onRenameFolder,
    onDeleteFolder,
    onRevealSelectedFolder,
    onCopySelectedFolderPath,
    gitFeaturesEnabled,
    showInbox,
    onGoBack,
    onGoForward,
    canGoBack,
    canGoForward,
  }), [
    onQuickOpen, onSelect, selection, onRenameFolder, onDeleteFolder,
    onRevealSelectedFolder, onCopySelectedFolderPath, gitFeaturesEnabled, showInbox,
    onGoBack, onGoForward, canGoBack, canGoForward,
  ])
}

function noteEntryState(activeEntry: VaultEntry | undefined) {
  return {
    activeFileKind: activeEntry?.fileKind ?? 'markdown',
    isArchived: activeEntry?.archived ?? false,
    isFavorite: activeEntry?.favorite ?? false,
    isOrganized: activeEntry?.organized ?? false,
  }
}

export function useNoteCommandGroup(config: CommandRegistryConfig, activeEntry: VaultEntry | undefined) {
  const {
    activeTabPath, locale, selection, onCreateNote, onCreateType, onSave,
    onUndo, onRedo, canUndo, canRedo, undoLabel, redoLabel,
    onFindInNote, onReplaceInNote, onPastePlainText, onDeleteNote, onArchiveNote, onUnarchiveNote,
    onChangeNoteType, onMoveNoteToFolder, canMoveNoteToFolder, onTurnCurrentBlockInto,
    onSetNoteIcon, onRemoveNoteIcon, activeNoteHasIcon, onOpenInNewWindow,
    onRevealActiveFile, onCopyActiveFilePath, onOpenActiveFileExternal,
    onCopyActiveDeepLink, onExportNoteAsPdf, onToggleFavorite, onToggleOrganized,
    onRestoreDeletedNote, canRestoreDeletedNote,
  } = config
  const hasActiveNote = activeTabPath !== null
  const { activeFileKind, isArchived, isFavorite, isOrganized } = noteEntryState(activeEntry)
  const folderCreateOptions = useMemo(() => currentFolderCreateOptions(selection), [selection])
  return useMemo(() => buildNoteCommands({
    hasActiveNote, activeTabPath, activeFileKind, isArchived, locale,
    currentFolderCreateOptions: folderCreateOptions, onCreateNote, onCreateType, onSave,
    onUndo, onRedo, canUndo, canRedo, undoLabel, redoLabel,
    onFindInNote, onReplaceInNote, onPastePlainText,
    onDeleteNote, onArchiveNote, onUnarchiveNote,
    onChangeNoteType, onMoveNoteToFolder, canMoveNoteToFolder,
    onTurnCurrentBlockInto,
    onSetNoteIcon, onRemoveNoteIcon, activeNoteHasIcon, onOpenInNewWindow,
    onRevealActiveFile, onCopyActiveFilePath, onOpenActiveFileExternal,
    onCopyActiveDeepLink, onExportNoteAsPdf,
    onToggleFavorite, isFavorite,
    onToggleOrganized, isOrganized,
    onRestoreDeletedNote, canRestoreDeletedNote,
  }), [
    hasActiveNote, activeTabPath, activeFileKind, isArchived, locale,
    folderCreateOptions, onCreateNote, onCreateType, onSave, onUndo, onRedo, canUndo, canRedo, undoLabel, redoLabel,
    onFindInNote, onReplaceInNote, onPastePlainText, onDeleteNote, onArchiveNote, onUnarchiveNote,
    onChangeNoteType, onMoveNoteToFolder, canMoveNoteToFolder, onTurnCurrentBlockInto,
    onSetNoteIcon, onRemoveNoteIcon, activeNoteHasIcon, onOpenInNewWindow,
    onRevealActiveFile, onCopyActiveFilePath, onOpenActiveFileExternal,
    onCopyActiveDeepLink, onExportNoteAsPdf,
    onToggleFavorite, isFavorite,
    onToggleOrganized, isOrganized, onRestoreDeletedNote, canRestoreDeletedNote,
  ])
}

export function useGitCommandGroup(config: CommandRegistryConfig) {
  const {
    modifiedCount, gitFeaturesEnabled, isGitVault, gitRepositories, canAddRemote, onAddRemote,
    onCommitPush, onGenerateCommitMessage, onInitializeGit, onPull, onPullRepository, onResolveConflicts, onSelect,
  } = config
  return useMemo(() => buildGitCommands({
    modifiedCount,
    gitFeaturesEnabled,
    isGitVault,
    repositories: gitRepositories,
    canAddRemote: canAddRemote ?? false,
    onAddRemote,
    onCommitPush,
    onGenerateCommitMessage,
    onInitializeGit,
    onPull,
    onPullRepository,
    onResolveConflicts,
    onSelect,
  }), [
    modifiedCount, gitFeaturesEnabled, isGitVault, gitRepositories, canAddRemote, onAddRemote,
    onCommitPush, onGenerateCommitMessage, onInitializeGit, onPull, onPullRepository, onResolveConflicts, onSelect,
  ])
}

export function useViewCommandGroup(config: CommandRegistryConfig) {
  const {
    activeTabPath, aiFeaturesEnabled, activeNoteModified, onSetViewMode, onToggleInspector,
    onToggleDiff, onToggleRawEditor, noteWidth, defaultNoteWidth, onSetNoteWidth, onSetDefaultNoteWidth,
    onToggleAIChat, onToggleTableOfContents, zoomLevel, onZoomIn, onZoomOut, onZoomReset,
    onCustomizeNoteListColumns, canCustomizeNoteListColumns, selection,
    selectedViewName, onMoveSelectedViewUp, onMoveSelectedViewDown, canMoveSelectedViewUp, canMoveSelectedViewDown,
  } = config
  const hasActiveNote = activeTabPath !== null
  const noteListColumnsLabel = config.noteListColumnsLabel ?? defaultNoteListColumnsLabel(selection)
  return useMemo(() => buildViewCommands({
    aiFeaturesEnabled,
    hasActiveNote, activeNoteModified, onSetViewMode, onToggleInspector,
    onToggleDiff, onToggleRawEditor, noteWidth, defaultNoteWidth, onSetNoteWidth, onSetDefaultNoteWidth, onToggleAIChat, onToggleTableOfContents, zoomLevel, onZoomIn, onZoomOut, onZoomReset,
    onCustomizeNoteListColumns, canCustomizeNoteListColumns, noteListColumnsLabel,
    selectedViewName, onMoveSelectedViewUp, onMoveSelectedViewDown, canMoveSelectedViewUp, canMoveSelectedViewDown,
  }), [
    aiFeaturesEnabled,
    hasActiveNote, activeNoteModified, onSetViewMode, onToggleInspector,
    onToggleDiff, onToggleRawEditor, noteWidth, defaultNoteWidth, onSetNoteWidth, onSetDefaultNoteWidth, onToggleAIChat, onToggleTableOfContents,
    zoomLevel, onZoomIn, onZoomOut, onZoomReset,
    onCustomizeNoteListColumns, canCustomizeNoteListColumns, noteListColumnsLabel,
    selectedViewName, onMoveSelectedViewUp, onMoveSelectedViewDown, canMoveSelectedViewUp, canMoveSelectedViewDown,
  ])
}

export function useSettingsCommandGroup(config: CommandRegistryConfig) {
  const {
    mcpStatus, vaultCount, isGettingStartedHidden, onOpenSettings, onOpenFeedback, onOpenDocs,
    onOpenVault, onCreateEmptyVault, onRemoveActiveVault, onRestoreGettingStarted,
    onCheckForUpdates, onInstallMcp, onReloadVault, onRepairVault,
    locale, systemLocale, selectedUiLanguage, onSetUiLanguage, onSetThemeMode,
  } = config
  return useMemo(() => buildSettingsCommands({
    mcpStatus, vaultCount, isGettingStartedHidden,
    onOpenSettings, onOpenFeedback, onOpenDocs, onOpenVault, onCreateEmptyVault, onRemoveActiveVault, onRestoreGettingStarted,
    onCheckForUpdates, onInstallMcp, onReloadVault, onRepairVault,
    locale, systemLocale, selectedUiLanguage, onSetUiLanguage, onSetThemeMode,
  }), [
    mcpStatus, vaultCount, isGettingStartedHidden, onOpenSettings, onOpenFeedback, onOpenDocs,
    onOpenVault, onCreateEmptyVault, onRemoveActiveVault, onRestoreGettingStarted,
    onCheckForUpdates, onInstallMcp, onReloadVault, onRepairVault,
    locale, systemLocale, selectedUiLanguage, onSetUiLanguage, onSetThemeMode,
  ])
}

export function useAiCommandGroup(config: CommandRegistryConfig) {
  const {
    aiFeaturesEnabled, aiAgentsStatus, vaultAiGuidanceStatus, selectedAiAgent, selectedAiAgentLabel,
    onOpenAiAgents, onRestoreVaultAiGuidance, onSetDefaultAiAgent, onCycleDefaultAiAgent,
  } = config
  return useMemo(() => buildAiAgentCommands({
    aiFeaturesEnabled,
    aiAgentsStatus,
    vaultAiGuidanceStatus,
    selectedAiAgent,
    selectedAiAgentLabel,
    onOpenAiAgents,
    onRestoreVaultAiGuidance,
    onSetDefaultAiAgent,
    onCycleDefaultAiAgent,
  }), [
    aiFeaturesEnabled,
    aiAgentsStatus, vaultAiGuidanceStatus, selectedAiAgent, selectedAiAgentLabel,
    onOpenAiAgents, onRestoreVaultAiGuidance, onSetDefaultAiAgent, onCycleDefaultAiAgent,
  ])
}

export function useTypeCommandGroup(config: CommandRegistryConfig) {
  const { entries, onCreateNoteOfType, onSelect } = config
  const vaultTypes = useMemo(() => extractVaultTypes(entries), [entries])
  return useMemo(
    () => buildTypeCommands(vaultTypes, onCreateNoteOfType, onSelect),
    [vaultTypes, onCreateNoteOfType, onSelect],
  )
}

export function useFilterCommandGroup(config: CommandRegistryConfig) {
  const { selection, noteListFilter, onSetNoteListFilter } = config
  const isSectionGroup = selection?.kind === 'sectionGroup'
  return useMemo(
    () => buildFilterCommands({ isSectionGroup, noteListFilter, onSetNoteListFilter }),
    [isSectionGroup, noteListFilter, onSetNoteListFilter],
  )
}
