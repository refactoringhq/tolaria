import { useCallback, useEffect, useRef } from 'react'
import { persistEditorStateBeforeMutation } from '../../utils/editorMutationFlush'
import { useAppSave } from '../useAppSave'
import { useAutoSync } from '../useAutoSync'
import { useConflictFlow } from '../useConflictFlow'
import { useConflictResolver } from '../useConflictResolver'
import { useMarkdownLinkVault } from '../useMarkdownLinkVault'
import { useNoteActions } from '../useNoteActions'
import { useMainAppNoteNavigation, useMainAppNoteTabs, useMainAppVaultRefresh } from './useMainAppNoteTabs'
import type { MainAppGitRefresh } from './useMainAppPreferences'

export type MainAppEditorFlush = ReturnType<typeof useMainAppEditorFlush>
export type MainAppNoteCore = ReturnType<typeof useMainAppNoteCore>

/** Hooks created later in the same render that earlier callbacks reach at call time. */
interface MainAppLateBindings {
  appSave: () => ReturnType<typeof useAppSave>
  autoSync: () => ReturnType<typeof useAutoSync>
  conflictFlow: () => ReturnType<typeof useConflictFlow>
}

function useMainAppConflictResolver(ctx: MainAppGitRefresh, late: MainAppLateBindings) {
  const { dialogs, vault, setToastMessage } = ctx
  return useConflictResolver({
    vaultPath: ctx.resolvedPath,
    onResolved: () => {
      dialogs.closeConflictResolver()
      late.autoSync().resumePull()
      vault.reloadVault()
      late.autoSync().triggerSync()
    },
    onToast: (msg) => setToastMessage(msg),
    onOpenFile: (relativePath) => late.conflictFlow().openConflictFileRef.current(relativePath),
  })
}

function useMainAppEditorFlush(ctx: MainAppGitRefresh) {
  const { markRecentVaultWrite, vault, refreshGitModifiedFiles, noteWindowParams, resolvedPath } = ctx
  const flushPendingEditorContentRef = useRef<((path: string) => void) | null>(null)
  const flushPendingRawContentRef = useRef<((path: string) => void) | null>(null)
  const appSaveFlushBeforeActionRef = useRef<((path: string) => Promise<unknown>) | null>(null)
  const appSavePendingForPathRef = useRef<((path: string) => Promise<unknown>) | null>(null)
  const flushEditorStateBeforeAction = useCallback(async (path: string) => {
    flushPendingEditorContentRef.current?.(path)
    flushPendingRawContentRef.current?.(path)
    await appSaveFlushBeforeActionRef.current?.(path)
  }, [])
  const flushEditorStateBeforeMutation = useCallback(
    (path: string) => persistEditorStateBeforeMutation({
      path,
      flushPendingEditorContent: flushPendingEditorContentRef.current,
      flushPendingRawContent: flushPendingRawContentRef.current,
      savePendingForPath: appSavePendingForPathRef.current,
    }),
    [],
  )
  const handleCreatedVaultEntryPersisting = useCallback((path: string) => {
    markRecentVaultWrite(path)
    vault.addPendingSave(path)
  }, [markRecentVaultWrite, vault])
  const handleCreatedVaultEntryPersisted = useCallback((path: string) => {
    markRecentVaultWrite(path)
    void refreshGitModifiedFiles()
  }, [markRecentVaultWrite, refreshGitModifiedFiles])
  const handleMissingActiveVault = useCallback(() => {
    if (!noteWindowParams && resolvedPath) vault.markVaultUnavailable(resolvedPath)
  }, [noteWindowParams, resolvedPath, vault])
  return {
    ...ctx, flushPendingEditorContentRef, flushPendingRawContentRef, appSaveFlushBeforeActionRef, appSavePendingForPathRef,
    flushEditorStateBeforeAction, flushEditorStateBeforeMutation, handleCreatedVaultEntryPersisting,
    handleCreatedVaultEntryPersisted, handleMissingActiveVault,
  }
}

function noteActionsOptions(ctx: MainAppEditorFlush, late: MainAppLateBindings): Parameters<typeof useNoteActions>[0] {
  const { vault, refreshGitModifiedFiles } = ctx
  return {
    addEntry: vault.addEntry,
    removeEntry: vault.removeEntry,
    entries: ctx.visibleEntries,
    flushBeforeNoteSwitch: ctx.flushEditorStateBeforeAction,
    flushBeforeNoteMutation: ctx.flushEditorStateBeforeMutation,
    reloadVault: vault.reloadVault,
    setToastMessage: ctx.setToastMessage,
    updateEntry: vault.updateEntry,
    vaultPath: ctx.resolvedPath,
    ...ctx.noteCreationScope,
    addPendingSave: ctx.handleCreatedVaultEntryPersisting,
    removePendingSave: vault.removePendingSave,
    trackUnsaved: vault.trackUnsaved,
    clearUnsaved: vault.clearUnsaved,
    unsavedPaths: vault.unsavedPaths,
    markContentPending: (path, content) => late.appSave().contentChangeRef.current(path, content),
    onNewNotePersisted: ctx.handleCreatedVaultEntryPersisted,
    onMissingActiveVault: ctx.handleMissingActiveVault,
    onTypeStateChanged: async () => { await vault.reloadVault() },
    replaceEntry: vault.replaceEntry,
    onInternalVaultWrite: ctx.markRecentVaultWrite,
    onFrontmatterPersisted: refreshGitModifiedFiles,
    onPathRenamed: (oldPath, newPath) => late.appSave().trackRenamedPath(oldPath, newPath),
    onOpenExternalFile: ctx.fileActions.openExternalFile,
  }
}

function autoSyncOptions(ctx: ReturnType<typeof useMainAppVaultRefresh>): Parameters<typeof useAutoSync>[0] {
  const { setToastMessage } = ctx
  return {
    enabled: ctx.canAutoSync,
    vaultPath: ctx.gitSurfaces.syncRepositoryPath,
    vaultPaths: ctx.activeGitRepositoryPaths,
    intervalMinutes: ctx.settings.auto_pull_interval_minutes,
    onVaultUpdated: ctx.handlePulledVaultUpdate,
    onSyncUpdated: ctx.refreshGitHistorySurfaces,
    onConflict: (files) => {
      const names = files.map((f) => f.split('/').pop()).join(', ')
      setToastMessage(`Conflict in ${names} — click to resolve`)
    },
    onToast: (msg) => setToastMessage(msg),
  }
}

type MainAppNavigation = ReturnType<typeof useMainAppNoteNavigation>

function conflictFlowOptions(
  ctx: MainAppNavigation,
  conflictResolver: ReturnType<typeof useConflictResolver>,
): Parameters<typeof useConflictFlow>[0] {
  const { autoSync, dialogs, notes } = ctx
  return {
    resolvedPath: autoSync.conflictVaultPath ?? ctx.graphDefaultWorkspacePath,
    entries: ctx.visibleEntries,
    conflictFiles: autoSync.conflictFiles,
    pausePull: autoSync.pausePull, resumePull: autoSync.resumePull,
    triggerSync: autoSync.triggerSync, reloadVault: ctx.vault.reloadVault,
    initConflictFiles: conflictResolver.initFiles,
    openConflictResolver: dialogs.openConflictResolver,
    closeConflictResolver: dialogs.closeConflictResolver,
    onSelectNote: notes.handleSelectNote,
    activeTabPath: notes.activeTabPath,
    setToastMessage: ctx.setToastMessage,
  }
}

function useMainAppSave(ctx: MainAppNavigation) {
  const { notes, vault, settings } = ctx
  const appSave = useAppSave({
    updateEntry: vault.updateEntry, setTabs: notes.setTabs, handleSwitchTab: notes.handleSwitchTab, setToastMessage: ctx.setToastMessage,
    loadModifiedFiles: ctx.refreshGitModifiedFiles, reloadViews: async () => { await vault.reloadViews() },
    trackUnsaved: vault.trackUnsaved, clearUnsaved: vault.clearUnsaved, unsavedPaths: vault.unsavedPaths,
    tabs: notes.tabs, activeTabPath: notes.activeTabPath,
    handleRenameNote: notes.handleRenameNote, handleRenameFilename: notes.handleRenameFilename,
    replaceEntry: vault.replaceEntry, resolvedPath: ctx.resolvedPath,
    writableVaultPaths: ctx.writableVaultPaths,
    initialH1AutoRenameEnabled: settings.initial_h1_auto_rename_enabled !== false,
    onInternalVaultWrite: ctx.markRecentVaultWrite,
    locale: ctx.appLocale,
  })
  useMarkdownLinkVault(vault.entries, ctx.resolvedPath)
  const { appSaveFlushBeforeActionRef, appSavePendingForPathRef } = ctx
  useEffect(() => {
    appSaveFlushBeforeActionRef.current = appSave.flushBeforeAction
    appSavePendingForPathRef.current = appSave.savePendingForPath
  }, [appSave.flushBeforeAction, appSave.savePendingForPath, appSaveFlushBeforeActionRef, appSavePendingForPathRef])
  return appSave
}

/**
 * Note tabs, sync, conflicts and saving reference each other: callbacks created
 * before a hook read it lazily, exactly as they would within one component body.
 */
export function useMainAppNoteCore(ctx: MainAppGitRefresh) {
  const late: MainAppLateBindings = {
    appSave: () => appSave,
    autoSync: () => autoSync,
    conflictFlow: () => conflictFlow,
  }
  const conflictResolver = useMainAppConflictResolver(ctx, late)
  const flush = useMainAppEditorFlush(ctx)
  const notes = useNoteActions(noteActionsOptions(flush, late))
  const tabs = useMainAppNoteTabs(flush, notes)
  const refresh = useMainAppVaultRefresh(tabs)
  const autoSync = useAutoSync(autoSyncOptions(refresh))
  const navigation = useMainAppNoteNavigation(refresh, autoSync)
  const conflictFlow = useConflictFlow(conflictFlowOptions(navigation, conflictResolver))
  const appSave = useMainAppSave(navigation)
  return { ...navigation, conflictResolver, conflictFlow, appSave }
}
