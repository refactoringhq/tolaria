import type { MainAppContext } from '../../hooks/main-app/useMainAppPublishedContext'
import { AppWorkspaceDialogs } from '../AppWorkspaceDialogs'
import { CommandPalette } from '../CommandPalette'
import { CommitDialog } from '../CommitDialog'
import { ConflictResolverModal } from '../ConflictResolverModal'
import { CreateTypeDialog } from '../CreateTypeDialog'
import { CreateViewDialog } from '../CreateViewDialog'
import { NoteRetargetingDialogs } from '../note-retargeting/NoteRetargetingDialogs'
import { QuickOpenPalette } from '../QuickOpenPalette'
import { SearchPanel } from '../SearchPanel'
import { SettingsPanel } from '../SettingsPanel'

function renderPalettes(ctx: MainAppContext) {
  const { dialogs, notes, appLocale, visibleEntries, quickPromptTarget } = ctx
  return (
    <>
      <QuickOpenPalette open={dialogs.showQuickOpen} entries={visibleEntries} isLoading={ctx.vault.isLoading} onSelect={notes.handleSelectNote} onCreateNote={(title) => notes.handleCreateNote(title, 'Note', 'quick_open')} onClose={dialogs.closeQuickOpen} locale={appLocale} />
      <CommandPalette
        open={dialogs.showCommandPalette}
        commands={ctx.commands}
        entries={visibleEntries}
        aiAgentReady={ctx.quickPromptTargetReady}
        aiAgentLabel={quickPromptTarget.label}
        aiModeEnabled={ctx.aiFeaturesEnabled}
        aiPromptTargetId={quickPromptTarget.id}
        locale={appLocale}
        onClose={dialogs.closeCommandPalette}
      />
      <SearchPanel open={dialogs.showSearch} vaultPath={ctx.resolvedPath} entries={visibleEntries} onSelectNote={notes.handleSelectNote} onClose={dialogs.closeSearch} />
    </>
  )
}

function renderCreationDialogs(ctx: MainAppContext) {
  const { dialogs, noteRetargetingUi } = ctx
  return (
    <>
      <CreateTypeDialog open={dialogs.showCreateTypeDialog} onClose={dialogs.closeCreateType} onCreate={ctx.handleCreateType} />
      <NoteRetargetingDialogs
        dialogState={noteRetargetingUi.dialogState}
        dialogEntry={noteRetargetingUi.dialogEntry}
        typeOptions={noteRetargetingUi.typeOptions}
        folderOptions={noteRetargetingUi.folderOptions}
        onClose={noteRetargetingUi.closeDialog}
        onSelectType={noteRetargetingUi.selectType}
        onSelectFolder={noteRetargetingUi.selectFolder}
      />
      <CreateViewDialog open={dialogs.showCreateViewDialog} onClose={dialogs.closeCreateView} onCreate={ctx.handleCreateOrUpdateView} availableFields={ctx.availableFields} locale={ctx.appLocale} editingView={dialogs.editingView?.definition ?? null} />
    </>
  )
}

function renderGitDialogs(ctx: MainAppContext) {
  const { commitFlow, conflictResolver, gitSurfaces } = ctx
  return (
    <>
      <CommitDialog
        open={commitFlow.showCommitDialog}
        modifiedCount={ctx.commitModifiedFiles.length}
        commitMode={commitFlow.commitMode}
        authorIdentity={commitFlow.authorIdentity}
        locale={ctx.appLocale}
        repositories={ctx.gitRepositories}
        selectedRepositoryPath={gitSurfaces.commitRepositoryPath}
        generatedMessage={commitFlow.generatedCommitMessage}
        generatedMessageKey={commitFlow.generatedCommitMessageKey}
        isGeneratingMessage={commitFlow.isGeneratingCommitMessage}
        suggestedMessage={ctx.suggestedCommitMessage}
        onGenerateMessage={commitFlow.generateCommitMessageForDialog}
        onRepositoryChange={gitSurfaces.setCommitRepositoryPath}
        onCommit={commitFlow.handleCommitPush}
        onClose={commitFlow.closeCommitDialog}
      />
      <ConflictResolverModal
        open={ctx.dialogs.showConflictResolver}
        fileStates={conflictResolver.fileStates}
        allResolved={conflictResolver.allResolved}
        committing={conflictResolver.committing}
        error={conflictResolver.error}
        onResolveFile={conflictResolver.resolveFile}
        onOpenInEditor={conflictResolver.openInEditor}
        onCommit={conflictResolver.commitResolution}
        onClose={ctx.conflictFlow.handleCloseConflictResolver}
      />
    </>
  )
}

function renderSettingsPanel(ctx: MainAppContext) {
  const { dialogs, vaultSwitcher } = ctx
  return (
    <SettingsPanel open={dialogs.showSettings} initialSectionId={ctx.settingsInitialSectionId} settings={ctx.settings} aiAgentsStatus={ctx.aiAgentsStatus} locale={ctx.appLocale} systemLocale={ctx.systemLocale} vaults={vaultSwitcher.allVaults} defaultWorkspacePath={vaultSwitcher.defaultWorkspacePath} onSetDefaultWorkspace={vaultSwitcher.setDefaultWorkspace} onRemoveVault={vaultSwitcher.removeVault} onReorderVaults={vaultSwitcher.reorderVaults} onUpdateWorkspaceIdentity={vaultSwitcher.updateWorkspaceIdentity} isGitVault={ctx.gitRepoState !== 'missing'} vaultPath={ctx.resolvedPath} onSave={ctx.saveSettings} onFeatureFlagsChanged={ctx.vault.reloadViews} onCopyMcpConfig={ctx.mcpSetupDialog.copyManualConfig} explicitOrganizationEnabled={ctx.explicitOrganizationEnabled} onSaveExplicitOrganization={ctx.handleSaveExplicitOrganization} platformCapabilities={ctx.platformCapabilities} onClose={dialogs.closeSettings} />
  )
}

function renderWorkspaceDialogs(ctx: MainAppContext) {
  const { dialogs, deleteActions, folderActions, appLocale } = ctx
  return (
    <AppWorkspaceDialogs
      feedback={{ open: ctx.showFeedback, onClose: ctx.closeFeedback, locale: appLocale }}
      mcp={{ enabled: ctx.platformCapabilities.mcp, controller: ctx.mcpSetupDialog, locale: appLocale }}
      clone={{
        open: dialogs.showCloneVault,
        onClose: dialogs.closeCloneVault,
        onVaultCloned: ctx.vaultSwitcher.handleVaultCloned,
      }}
      noteDelete={{
        confirmation: deleteActions.confirmDelete,
        onConfirm: () => deleteActions.confirmDelete?.onConfirm(),
        onCancel: () => deleteActions.setConfirmDelete(null),
      }}
      folderDelete={{
        confirmation: folderActions.confirmDeleteFolder,
        onConfirm: folderActions.confirmDeleteSelectedFolder,
        onCancel: folderActions.cancelDeleteFolder,
      }}
    />
  )
}

export function renderMainAppDialogs(ctx: MainAppContext) {
  return (
    <>
      {renderPalettes(ctx)}
      {renderCreationDialogs(ctx)}
      {renderGitDialogs(ctx)}
      {renderSettingsPanel(ctx)}
      {renderWorkspaceDialogs(ctx)}
    </>
  )
}
