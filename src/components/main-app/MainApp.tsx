import { useMainAppCommandHandlers } from '../../hooks/main-app/useMainAppCommandHandlers'
import { useMainAppCommitFlow } from '../../hooks/main-app/useMainAppCommitFlow'
import { useMainAppEditorState } from '../../hooks/main-app/useMainAppEditorState'
import { useMainAppEntryActions } from '../../hooks/main-app/useMainAppEntryActions'
import { useMainAppGitFiles } from '../../hooks/main-app/useMainAppGitFiles'
import { useMainAppNoteCore } from '../../hooks/main-app/useMainAppNoteCore'
import { useMainAppGitRefresh, useMainAppPreferences } from '../../hooks/main-app/useMainAppPreferences'
import { useMainAppPublishedContext } from '../../hooks/main-app/useMainAppPublishedContext'
import { useMainAppRuntime, useMainAppSelectionState } from '../../hooks/main-app/useMainAppRuntime'
import { useMainAppAiWorkspace, useMainAppShell, useMainAppStartup } from '../../hooks/main-app/useMainAppShell'
import { useMainAppTrackedEditing } from '../../hooks/main-app/useMainAppTrackedEditing'
import { useMainAppRetargeting, useMainAppWindow } from '../../hooks/main-app/useMainAppWindow'
import { useMainAppWorkspaceActions } from '../../hooks/main-app/useMainAppWorkspaceActions'
import type { NoteWindowParams } from '../../utils/windowMode'
import { AppWorkspaceStartup } from '../AppWorkspaceStartup'
import { renderMainAppWorkspace } from './mainAppWorkspace'

/**
 * Main desktop window. Each stage hook adds its state and callbacks to the shared
 * context in the order App.tsx always called them, so effects keep their order.
 */
export function MainApp({ noteWindowParams }: { noteWindowParams: NoteWindowParams | null }) {
  const shell = useMainAppShell(noteWindowParams)
  const startup = useMainAppStartup(shell, { getNotes: () => core.notes })
  const runtime = useMainAppSelectionState(useMainAppRuntime(useMainAppAiWorkspace(startup)))
  const core = useMainAppNoteCore(useMainAppGitRefresh(useMainAppPreferences(runtime)))
  const gitFiles = useMainAppGitFiles(useMainAppWorkspaceActions(core))
  const editing = useMainAppEntryActions(useMainAppTrackedEditing(useMainAppCommitFlow(gitFiles)))
  const commands = useMainAppCommandHandlers(useMainAppRetargeting(useMainAppWindow(editing)))
  const ctx = useMainAppPublishedContext(useMainAppEditorState(commands))

  return (
    <AppWorkspaceStartup
      initialLoadComplete={ctx.vault.hasCompletedInitialLoad}
      vaultContentLoading={ctx.isVaultContentLoading}
      showStartupScreen={ctx.shouldShowStartupScreen}
      startup={{
        aiAgentsOnboarding: ctx.aiAgentsOnboarding,
        aiAgentsStatus: ctx.aiAgentsStatus,
        isOffline: ctx.networkStatus.isOffline,
        isStartupLoading: ctx.isStartupLoading,
        locale: ctx.appLocale,
        noteWindowParams,
        onboarding: ctx.onboarding,
        runtimeMissingVaultPath: ctx.runtimeMissingVaultPath,
        saveSettings: ctx.saveSettings,
        settings: ctx.settings,
        settingsLoaded: ctx.settingsLoaded,
        shouldResumeFreshStartOnboarding: ctx.shouldResumeFreshStartOnboarding,
        showMcpSetupDialog: ctx.mcpSetupDialog.open,
        setToastMessage: ctx.setToastMessage,
        toastMessage: ctx.toastMessage,
        vaultSwitcher: ctx.vaultSwitcher,
      }}
    >
      {renderMainAppWorkspace(ctx)}
    </AppWorkspaceStartup>
  )
}
