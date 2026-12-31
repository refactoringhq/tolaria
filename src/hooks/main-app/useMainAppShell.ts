import { useCallback, useMemo, useRef, useState } from 'react'
import type { NoteListMultiSelectionCommands } from '../../components/note-list/multiSelectionCommands'
import type { WebDialog } from '../../components/web-chrome/WebDialogs'
import { CONTRIBUTION_ANALYTICS_EVENT, TOLARIA_DISCORD_INVITE_URL, TOLARIA_DOCS_URL } from '../../constants/feedback'
import type { AiTarget } from '../../lib/aiTargets'
import { trackEvent } from '../../lib/telemetry'
import type { ToastContent } from '../../lib/toastContent'
import type { VaultEntry } from '../../types'
import { aiWorkspaceWindowContextForPath } from '../../utils/appOrchestration'
import { INBOX_SELECTION } from '../../utils/organizationWorkflow'
import { openExternalUrl } from '../../utils/url'
import type { NoteWindowParams } from '../../utils/windowMode'
import { useAiFeatures } from '../useAiFeatures'
import { useAppAiWorkspaceBridge } from '../useAppAiWorkspaceBridge'
import { useAppCollectionNavigation } from '../useAppCollectionNavigation'
import { useAppShellPlatform } from '../useAppShellPlatform'
import { useAppVaultStartup } from '../useAppVaultStartup'
import { useDialogs } from '../useDialogs'
import { useLayoutPanels } from '../useLayoutPanels'
import { useNetworkStatus } from '../useNetworkStatus'
import { useSettings } from '../useSettings'
import { useWorkspaceAiOnboarding } from '../useWorkspaceAiOnboarding'

export type MainAppShell = ReturnType<typeof useMainAppShell>
export type MainAppStartup = ReturnType<typeof useMainAppStartup>
export type MainAppAiWorkspace = ReturnType<typeof useMainAppAiWorkspace>

/** Late-bound access to the open-note tabs, which are created after vault startup. */
export interface MainAppLateNotes {
  getNotes: () => { closeAllTabs: () => void }
}

export function useMainAppShell(noteWindowParams: NoteWindowParams | null) {
  const secondaryWindow = Boolean(noteWindowParams)
  const { platformCapabilities, vaultBackend, webShell } = useAppShellPlatform()
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false)
  const [webDialog, setWebDialog] = useState<WebDialog>('none')
  const { selections, noteList, collectionLayout } = useAppCollectionNavigation()
  const { selection, selectionRef, setSelection, neighborhoodHistoryRef, handleSetSelection, handleEnterNeighborhood } = selections
  const { noteListFilter, setNoteListFilter, inboxPeriod } = noteList
  const layout = useLayoutPanels(secondaryWindow ? { initialInspectorCollapsed: true } : undefined)
  const visibleNotesRef = useRef<VaultEntry[]>([])
  const multiSelectionCommandRef = useRef<NoteListMultiSelectionCommands | null>(null)
  const [toastMessage, setToastMessage] = useState<ToastContent | null>(null)
  const [gitHistoryRefreshKey, setGitHistoryRefreshKey] = useState(0)
  const dialogs = useDialogs()
  return {
    noteWindowParams, secondaryWindow, platformCapabilities, vaultBackend, webShell,
    workspacePickerOpen, setWorkspacePickerOpen, webDialog, setWebDialog, collectionLayout,
    selection, selectionRef, setSelection, neighborhoodHistoryRef, handleSetSelection, handleEnterNeighborhood,
    noteListFilter, setNoteListFilter, inboxPeriod, layout, setInspectorCollapsed: layout.setInspectorCollapsed,
    visibleNotesRef, multiSelectionCommandRef, toastMessage, setToastMessage,
    gitHistoryRefreshKey, setGitHistoryRefreshKey, dialogs,
  }
}

function useMainAppFeedback() {
  const [showFeedback, setShowFeedback] = useState(false)
  const openFeedback = useCallback(() => setShowFeedback(true), [])
  const closeFeedback = useCallback(() => setShowFeedback(false), [])
  const openDocs = useCallback(() => {
    void openExternalUrl(TOLARIA_DOCS_URL)
  }, [])
  const openDiscord = useCallback((surface: 'sidebar' | 'native_menu') => {
    trackEvent(CONTRIBUTION_ANALYTICS_EVENT, { action: 'discord', surface })
    void openExternalUrl(TOLARIA_DISCORD_INVITE_URL)
  }, [])
  return { showFeedback, openFeedback, closeFeedback, openDocs, openDiscord }
}

export function useMainAppStartup(ctx: MainAppShell, { getNotes }: MainAppLateNotes) {
  const { noteWindowParams, secondaryWindow, handleSetSelection, setToastMessage } = ctx
  const feedback = useMainAppFeedback()
  const networkStatus = useNetworkStatus()
  const { settings, loaded: settingsLoaded, saveSettings } = useSettings()
  const aiFeaturesEnabled = useAiFeatures(settings)

  // The switch callback is called on user interaction, after note actions are ready.
  const { vaultSwitcher, onboarding, cloneGettingStartedVault, resolvedPath } = useAppVaultStartup({
    noteWindowParams,
    onSwitch: () => {
      if (secondaryWindow) return
      handleSetSelection(INBOX_SELECTION)
      getNotes().closeAllTabs()
    },
    onToast: setToastMessage,
  })
  const { aiAgentsStatus, aiAgentsOnboarding, modelSelectorAvailable } = useWorkspaceAiOnboarding({
    enabled: aiFeaturesEnabled,
    vaultReady: onboarding.state.status === 'ready',
    secondaryWindow,
  })
  const aiWorkspaceWindowContext = useMemo(() => aiWorkspaceWindowContextForPath(resolvedPath), [resolvedPath])
  return {
    ...ctx, ...feedback, networkStatus, settings, settingsLoaded, saveSettings, aiFeaturesEnabled,
    vaultSwitcher, onboarding, cloneGettingStartedVault, resolvedPath, selectedVaultPath: vaultSwitcher.selectedVaultPath,
    aiAgentsStatus, aiAgentsOnboarding, modelSelectorAvailable, aiWorkspaceWindowContext,
  }
}

function useMainAppAiWorkspaceHistory() {
  const [lastAiWorkspaceConversationId, setLastAiWorkspaceConversationId] = useState<string | null>(null)
  const handleActiveAiWorkspaceConversationChange = useCallback((id: string) => {
    setLastAiWorkspaceConversationId(id)
  }, [])
  const [lastAiWorkspaceTarget, setLastAiWorkspaceTarget] = useState<AiTarget | null>(null)
  const handleActiveAiWorkspaceTargetChange = useCallback((target: AiTarget) => {
    setLastAiWorkspaceTarget((current) => (current?.id === target.id ? current : target))
  }, [])
  return {
    lastAiWorkspaceConversationId,
    handleActiveAiWorkspaceConversationChange,
    lastAiWorkspaceTarget,
    handleActiveAiWorkspaceTargetChange,
  }
}

export function useMainAppAiWorkspace(ctx: MainAppStartup) {
  const { aiFeaturesEnabled, dialogs, modelSelectorAvailable } = ctx
  const { closeAIChat, openAIChat, showAIChat } = dialogs
  const [settingsInitialSectionId, setSettingsInitialSectionId] = useState<string | null>(null)
  const {
    effectiveShowAIChat,
    handleOpenAiSettings,
    handleOpenDockedAiWorkspace,
  } = useAppAiWorkspaceBridge({
    aiFeaturesEnabled,
    aiWorkspaceWindow: false,
    closeAIChat,
    modelSelectorAvailable,
    openAIChat,
    openSettings: dialogs.openSettings,
    setSettingsInitialSectionId,
    showAIChat,
  })
  const handleToggleAiWorkspace = useCallback(() => {
    if (effectiveShowAIChat) {
      closeAIChat()
      return
    }
    handleOpenDockedAiWorkspace()
  }, [closeAIChat, effectiveShowAIChat, handleOpenDockedAiWorkspace])
  const history = useMainAppAiWorkspaceHistory()
  return {
    ...ctx, ...history, closeAIChat, settingsInitialSectionId, setSettingsInitialSectionId,
    effectiveShowAIChat, handleOpenAiSettings, handleToggleAiWorkspace,
  }
}
