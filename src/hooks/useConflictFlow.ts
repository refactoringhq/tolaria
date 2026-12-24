import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { isTauri, mockInvoke } from '../mock-tauri'
import type { VaultEntry } from '../types'
import { openLocalFileOrReport } from '../utils/openLocalFileOrReport'
import { findByNotePath, joinVaultPath, normalizeNotePathForIdentity, notePathsMatch } from '../utils/notePathIdentity'

function tauriCall<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  return isTauri() ? invoke<T>(cmd, args) : mockInvoke<T>(cmd, args)
}

interface ConflictFlowDeps {
  resolvedPath: string
  entries: VaultEntry[]
  conflictFiles: string[]
  pausePull: () => void
  resumePull: () => void
  triggerSync: (repositoryPath?: string) => void
  reloadVault: () => Promise<unknown>
  initConflictFiles: (files: string[], repositoryPath: string) => void
  openConflictResolver: () => void
  closeConflictResolver: () => void
  onSelectNote: (entry: VaultEntry) => void
  activeTabPath: string | null
  setToastMessage: (msg: string | null) => void
}

async function fetchConflictFiles(vaultPath: string): Promise<string[]> {
  return tauriCall<string[]>('get_conflict_files', { vaultPath })
}

type ConflictStrategy = 'ours' | 'theirs'

interface ConflictFileTarget {
  vaultPath: string
  file: string
}

interface InlineResolutionRequest {
  vaultPath: string
  filePath: string
  strategy: ConflictStrategy
  manual: boolean
}

async function inspectManualConflict({ vaultPath, file }: ConflictFileTarget) {
  const remaining = await fetchConflictFiles(vaultPath)
  if (remaining.includes(file)) return null
  const mode = remaining.length === 0 ? await tauriCall<string>('get_conflict_mode', { vaultPath }) : null
  return { remaining, needsCommit: mode === 'merge' || mode === 'rebase' }
}

async function applyInlineResolution({ vaultPath, file }: ConflictFileTarget, strategy: ConflictStrategy) {
  await tauriCall('git_resolve_conflict', { vaultPath, file, strategy })
  const remaining = await fetchConflictFiles(vaultPath)
  return { remaining, needsCommit: remaining.length === 0 }
}

function conflictFileTarget(vaultPath: string, filePath: string): ConflictFileTarget {
  const file = normalizeNotePathForIdentity(filePath).replace(`${normalizeNotePathForIdentity(vaultPath)}/`, '')
  return { vaultPath, file }
}

async function resolveAndCommitInline({ vaultPath, filePath, strategy, manual }: InlineResolutionRequest) {
  const target = conflictFileTarget(vaultPath, filePath)
  const inspected = manual ? await inspectManualConflict(target) : null
  const outcome = inspected ?? await applyInlineResolution(target, strategy)
  if (outcome.needsCommit) await commitMergeResolution(vaultPath)
  return outcome
}

async function commitMergeResolution(vaultPath: string): Promise<void> {
  await tauriCall('git_commit_conflict_resolution', { vaultPath })
}

interface ConflictBatch {
  repositoryPath: string
  files: string[]
}

function hasConflictedPath(batch: ConflictBatch | null, path: string): boolean {
  if (!batch) return false
  return batch.files.some((file) => notePathsMatch(joinVaultPath(batch.repositoryPath, file), path))
}

function useOpenConflictFileRef({
  closeConflictResolver,
  entries,
  onSelectNote,
  dialogRef,
  onManualOpen,
}: Pick<ConflictFlowDeps, 'closeConflictResolver' | 'entries' | 'onSelectNote'> & { dialogRef: RefObject<ConflictBatch | null>; onManualOpen: (batch: ConflictBatch) => void }) {
  const openConflictFileRef = useRef<(relativePath: string) => void>(() => {})
  useEffect(() => {
    openConflictFileRef.current = (relativePath: string) => {
      const batch = dialogRef.current
      if (!batch) return
      const vaultPath = batch.repositoryPath
      const fullPath = joinVaultPath(vaultPath, relativePath)
      const entry = findByNotePath(entries, fullPath)
      if (entry) {
        onManualOpen({ repositoryPath: vaultPath, files: [relativePath] })
        onSelectNote(entry)
        closeConflictResolver()
      } else {
        void openLocalFileOrReport(fullPath, vaultPath)
      }
    }
  }, [closeConflictResolver, dialogRef, entries, onManualOpen, onSelectNote])
  return openConflictFileRef
}

function useConflictDialogOpener(
  options: Pick<ConflictFlowDeps, 'conflictFiles' | 'resolvedPath' | 'pausePull' | 'initConflictFiles' | 'openConflictResolver' | 'setToastMessage'>,
  dialogRef: RefObject<ConflictBatch | null>,
  requestIdRef: RefObject<number>,
) {
  const { conflictFiles, resolvedPath, pausePull, initConflictFiles, openConflictResolver, setToastMessage } = options
  return useCallback(async (requestedPath?: string) => {
    const explicitRepository = typeof requestedPath === 'string'
    const repositoryPath = explicitRepository ? requestedPath : resolvedPath
    const request = ++requestIdRef.current
    let files = explicitRepository ? [] : conflictFiles
    if (files.length === 0) {
      try {
        files = await fetchConflictFiles(repositoryPath)
      } catch {
        return
      }
      if (request !== requestIdRef.current) return
      if (files.length === 0) {
        setToastMessage('No merge conflicts to resolve')
        return
      }
    }
    pausePull()
    dialogRef.current = { repositoryPath, files }
    initConflictFiles(files, repositoryPath)
    openConflictResolver()
  }, [conflictFiles, dialogRef, resolvedPath, pausePull, requestIdRef, initConflictFiles, openConflictResolver, setToastMessage])
}

function updateManualConflictFiles(
  manual: ConflictBatch | null,
  remaining: string[],
  setManualConflict: Dispatch<SetStateAction<ConflictBatch | null>>,
) {
  if (!manual) return
  setManualConflict((current) => current === manual ? { ...manual, files: remaining } : current)
}

type ResolutionOutcomeActions = Pick<ConflictFlowDeps, 'reloadVault' | 'resumePull' | 'triggerSync' | 'setToastMessage'>

interface ResolutionOutcome {
  remaining: string[]
  needsCommit: boolean
}

function remainingConflictsToast(count: number): string {
  return `Resolved — ${count} conflict${count > 1 ? 's' : ''} remaining`
}

function applyResolutionOutcome(
  { remaining, needsCommit }: ResolutionOutcome,
  manual: ConflictBatch | null,
  { reloadVault, resumePull, triggerSync, setToastMessage }: ResolutionOutcomeActions,
) {
  if (remaining.length > 0) {
    reloadVault()
    setToastMessage(remainingConflictsToast(remaining.length))
    return
  }
  if (manual) resumePull()
  reloadVault()
  triggerSync(manual?.repositoryPath)
  setToastMessage(needsCommit ? 'All conflicts resolved — merge committed' : null)
}

function useConflictResolutionActions(
  options: Pick<ConflictFlowDeps, 'resolvedPath' | 'reloadVault' | 'resumePull' | 'triggerSync' | 'setToastMessage'>,
  manualConflict: ConflictBatch | null,
  setManualConflict: Dispatch<SetStateAction<ConflictBatch | null>>,
) {
  const { resolvedPath, reloadVault, resumePull, triggerSync, setToastMessage } = options
  const handleResolveConflictInline = useCallback(
    async (filePath: string, strategy: ConflictStrategy) => {
    const manual = hasConflictedPath(manualConflict, filePath) ? manualConflict : null
    const repositoryPath = manual?.repositoryPath ?? resolvedPath
    try {
      const { remaining, needsCommit } = await resolveAndCommitInline({ vaultPath: repositoryPath, filePath, strategy, manual: manual !== null })
      updateManualConflictFiles(manual, remaining, setManualConflict)
      applyResolutionOutcome({ remaining, needsCommit }, manual, { reloadVault, resumePull, triggerSync, setToastMessage })
    } catch (err) {
      setToastMessage(`Failed to resolve conflict: ${err}`)
    }
    },
    [manualConflict, resolvedPath, reloadVault, resumePull, triggerSync, setManualConflict, setToastMessage],
  )

  const handleKeepMine = useCallback(
    (path: string) => handleResolveConflictInline(path, 'ours'),
    [handleResolveConflictInline],
  )
  const handleKeepTheirs = useCallback(
    (path: string) => handleResolveConflictInline(path, 'theirs'),
    [handleResolveConflictInline],
  )
  return { handleKeepMine, handleKeepTheirs }
}

export function useConflictFlow(options: ConflictFlowDeps) {
  const { resolvedPath, entries, conflictFiles, resumePull, closeConflictResolver, onSelectNote, activeTabPath } = options
  const dialogRef = useRef<ConflictBatch | null>(null)
  const requestIdRef = useRef(0)
  const [manualConflict, setManualConflict] = useState<ConflictBatch | null>(null)
  const openConflictFileRef = useOpenConflictFileRef({ closeConflictResolver, entries, onSelectNote, dialogRef, onManualOpen: setManualConflict })

  const handleOpenConflictResolver = useConflictDialogOpener(options, dialogRef, requestIdRef)
  const { handleKeepMine, handleKeepTheirs } = useConflictResolutionActions(options, manualConflict, setManualConflict)
  const handleCloseConflictResolver = useCallback(() => {
    requestIdRef.current++
    resumePull()
    closeConflictResolver()
  }, [resumePull, closeConflictResolver])

  const syncConflicts = { repositoryPath: resolvedPath, files: conflictFiles }
  const isConflicted = activeTabPath !== null && (
    hasConflictedPath(syncConflicts, activeTabPath) ||
    hasConflictedPath(manualConflict, activeTabPath)
  )

  return {
    openConflictFileRef,
    handleOpenConflictResolver,
    handleCloseConflictResolver,
    handleKeepMine,
    handleKeepTheirs,
    isConflicted,
  }
}
