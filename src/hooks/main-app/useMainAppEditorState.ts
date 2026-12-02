import { useAppSidebarSync } from '../useAppSidebarSync'
import { useAppActiveEditor, useAppWorkspaceStartupState } from '../useAppWorkspaceView'
import { useDeepLinks } from '../useDeepLinks'
import { useNoteGitUrls } from '../useNoteGitUrls'
import { type MainAppCommandHandlers, useMainAppCommandAiActions } from './useMainAppCommandHandlers'

export type MainAppEditorState = ReturnType<typeof useMainAppEditorState>
type MainAppActiveEditor = ReturnType<typeof useMainAppActiveEditor>
type MainAppStartupState = ReturnType<typeof useMainAppStartupState>

function useMainAppActiveEditor(ctx: MainAppCommandHandlers) {
  const { notes } = ctx
  const {
    noteWidth: activeNoteWidth,
    setDefaultNoteWidth: handleSetDefaultNoteWidth,
    setNoteWidth: handleSetActiveNoteWidth,
    toggleNoteWidth: handleToggleNoteWidth,
    ...activeEditor
  } = useAppActiveEditor({
    tabs: notes.tabs,
    activeTabPath: notes.activeTabPath,
    vaultPath: ctx.resolvedPath,
    settings: ctx.settings,
    saveSettings: ctx.saveSettings,
    updateFrontmatter: notes.handleUpdateFrontmatter,
    setToastMessage: ctx.setToastMessage,
  }, {
    onSelectNote: notes.handleSelectNote,
    pdfExportRef: ctx.pdfExportRef,
  })
  return {
    ...ctx, ...activeEditor, activeNoteWidth, handleSetDefaultNoteWidth, handleSetActiveNoteWidth, handleToggleNoteWidth,
  }
}

function useMainAppStartupState(ctx: MainAppActiveEditor) {
  const startupState = useAppWorkspaceStartupState({
    aiAgentsPromptVisible: ctx.aiAgentsOnboarding.showPrompt,
    isNoteWindow: Boolean(ctx.noteWindowParams),
    onboardingState: ctx.onboarding.state,
    runtimeMissingVaultPath: ctx.runtimeMissingVaultPath,
    selectedVaultPath: ctx.selectedVaultPath,
    settingsLoaded: ctx.settingsLoaded,
    showMcpSetupDialog: ctx.mcpSetupDialog.open,
    telemetryConsent: ctx.settings.telemetry_consent,
    vaultIsLoading: ctx.vault.isLoading,
    vaultSwitcher: ctx.vaultSwitcher,
  }, {
    enabled: ctx.showPrimaryDesktopChrome,
    sidebarVisible: ctx.sidebarVisible,
    zoomLevel: ctx.zoom.zoomLevel,
  })
  return { ...ctx, ...startupState }
}

function useMainAppLinks(ctx: MainAppStartupState) {
  const { resolvedPath, appLocale, setToastMessage, vaultSwitcher } = ctx
  const deepLinks = useDeepLinks({
    activeEntry: ctx.activeTabEntry,
    currentVaultPath: resolvedPath,
    enabled: !ctx.noteWindowParams,
    entries: ctx.visibleEntries,
    isVaultContentLoading: ctx.isVaultContentLoading,
    locale: appLocale,
    onSelectNote: ctx.notes.handleSelectNote,
    onSwitchVault: vaultSwitcher.switchVault,
    reloadVault: ctx.vault.reloadVault,
    setToastMessage,
    vaultListLoaded: vaultSwitcher.loaded,
    vaults: vaultSwitcher.allVaults,
  })
  const noteGitUrls = useNoteGitUrls({
    currentVaultPath: resolvedPath,
    locale: appLocale,
    remoteStatusForRepository: ctx.gitSurfaces.remoteStatusForRepository,
    setToastMessage,
  })
  return { deepLinks, noteGitUrls }
}

export function useMainAppEditorState(ctx: MainAppCommandHandlers) {
  const startup = useMainAppStartupState(useMainAppActiveEditor(ctx))
  const links = useMainAppLinks(startup)
  const commandActions = useMainAppCommandAiActions(ctx)
  const sidebarSync = useAppSidebarSync({
    autoSync: ctx.autoSync,
    gitSurfaces: ctx.gitSurfaces,
    graphDefaultWorkspacePath: ctx.graphDefaultWorkspacePath,
    gitFeaturesEnabled: ctx.gitFeaturesEnabled,
    isGitVault: ctx.isGitVault,
    offline: ctx.networkStatus.isOffline,
    openConflictResolver: ctx.conflictFlow.handleOpenConflictResolver,
  })
  const { handleSetViewMode, setWorkspacePickerOpen } = ctx
  const handleOpenWorkspacePicker = () => {
    handleSetViewMode('all')
    setWorkspacePickerOpen(true)
  }
  return { ...startup, ...links, ...commandActions, sidebarSync, handleOpenWorkspacePicker }
}
