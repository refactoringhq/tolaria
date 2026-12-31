import { startTransition, useCallback, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { isTauri, mockInvoke } from '../mock-tauri'
import { trackEvent } from '../lib/telemetry'
import { deleteRemoteNotes, hasRemoteVault } from '../lib/remoteNotes'
import type { ToastContent } from '../lib/toastContent'
import { rememberOwnDeletion } from './ownDeletions'
import type { NoteTrash } from './useNoteTrash'

interface DeleteQuestion {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  restorable?: boolean
}

interface ConfirmDeleteState extends DeleteQuestion {
  onConfirm: () => void
}

interface UseDeleteActionsInput {
  /** Called to deselect the note if it is currently open. */
  onDeselectNote: (path: string) => void
  removeEntry: (path: string) => void
  removeEntries?: (paths: string[]) => void
  resolveVaultPathForPath?: (path: string) => string | null | undefined
  refreshModifiedFiles: () => Promise<unknown> | undefined
  reloadVault: () => Promise<unknown> | undefined
  setToastMessage: (msg: ToastContent | null) => void
  /** Where deleted notes can come back; everywhere else deleting is final. */
  trash?: NoteTrash
}

interface DeleteCommandBatch {
  paths: string[]
  vaultPath?: string
}

const describeNotes = (count: number): string => (
  count === 1 ? 'note' : `${count} notes`
)

const buildDeleteProgressMessage = (count: number): string => `Deleting ${describeNotes(count)}...`

const buildDeleteFailureMessage = (error: unknown, count: number): string => (
  `Failed to delete ${describeNotes(count)}: ${error}`
)

const buildPartialDeleteMessage = (deletedCount: number, requestedCount: number): string => {
  if (deletedCount === 0) {
    return `Failed to delete ${describeNotes(requestedCount)}. The note list was reloaded.`
  }
  return `Deleted ${deletedCount} of ${requestedCount} notes. The note list was reloaded to recover failed items.`
}

const deleteCommandArgs = ({ paths, vaultPath }: DeleteCommandBatch): { paths: string[]; vaultPath?: string } => (
  vaultPath ? { paths, vaultPath } : { paths }
)

function groupDeletePathsByVault(
  paths: string[],
  resolveVaultPathForPath?: (path: string) => string | null | undefined,
): DeleteCommandBatch[] {
  if (!resolveVaultPathForPath) return [{ paths }]

  const batches = new Map<string, DeleteCommandBatch>()
  for (const path of paths) {
    const vaultPath = resolveVaultPathForPath(path)?.trim() || undefined
    const key = vaultPath ?? ''
    const batch = batches.get(key)
    if (batch) {
      batch.paths.push(path)
      continue
    }
    batches.set(key, { paths: [path], vaultPath })
  }

  return [...batches.values()]
}

async function runDeleteCommand(
  paths: string[],
  resolveVaultPathForPath?: (path: string) => string | null | undefined,
): Promise<string[]> {
  if (hasRemoteVault()) return deleteRemoteNotes(paths)
  const batches = groupDeletePathsByVault(paths, resolveVaultPathForPath)
  const deletedGroups = await Promise.all(batches.map((batch) => (
    isTauri()
      ? invoke<string[]>('batch_delete_notes_async', deleteCommandArgs(batch))
      : mockInvoke<string[]>('batch_delete_notes', deleteCommandArgs(batch))
  )))
  return deletedGroups.flat()
}

function useOptimisticRemoval({
  onDeselectNote,
  removeEntry,
  removeEntries,
}: Pick<UseDeleteActionsInput, 'onDeselectNote' | 'removeEntry' | 'removeEntries'>) {
  return useCallback((paths: string[]) => {
    rememberOwnDeletion(paths)
    startTransition(() => {
      for (const path of paths) onDeselectNote(path)
      if (removeEntries) {
        removeEntries(paths)
        return
      }
      for (const path of paths) removeEntry(path)
    })
  }, [onDeselectNote, removeEntries, removeEntry])
}

function useDeleteRunner({
  onDeselectNote,
  removeEntry,
  removeEntries,
  resolveVaultPathForPath,
  refreshModifiedFiles,
  reloadVault,
  setToastMessage,
  trash,
}: UseDeleteActionsInput) {
  const [pendingDeleteCount, setPendingDeleteCount] = useState(0)

  const reconcileDeleteFailure = useCallback(async () => {
    await Promise.allSettled([
      Promise.resolve(reloadVault()),
      Promise.resolve(refreshModifiedFiles()),
    ])
  }, [refreshModifiedFiles, reloadVault])

  const optimisticallyRemoveEntries = useOptimisticRemoval({ onDeselectNote, removeEntry, removeEntries })

  const deleteNotesFromDisk = useCallback(async (paths: string[]) => {
    if (paths.length === 0) return 0

    const keeping = trash?.keep(paths)
    setPendingDeleteCount((count) => count + paths.length)
    setToastMessage(buildDeleteProgressMessage(paths.length))
    optimisticallyRemoveEntries(paths)

    try {
      const kept = keeping && await keeping
      const deletedPaths = await runDeleteCommand(paths, resolveVaultPathForPath)
      const deletedCount = deletedPaths.length

      if (deletedCount > 0) {
        trackEvent('note_deleted')
      }

      if (deletedCount !== paths.length) {
        await reconcileDeleteFailure()
        setToastMessage(buildPartialDeleteMessage(deletedCount, paths.length))
        return deletedCount
      }

      await Promise.resolve(refreshModifiedFiles())
      setToastMessage(kept ? kept() : buildDeleteSuccessMessage(deletedCount))
      return deletedCount
    } catch (e) {
      await reconcileDeleteFailure()
      setToastMessage(buildDeleteFailureMessage(e, paths.length))
      return 0
    } finally {
      setPendingDeleteCount((count) => Math.max(0, count - paths.length))
    }
  }, [optimisticallyRemoveEntries, reconcileDeleteFailure, refreshModifiedFiles, resolveVaultPathForPath, setToastMessage, trash])

  const deleteNoteFromDisk = useCallback(async (path: string) => {
    const deletedCount = await deleteNotesFromDisk([path])
    return deletedCount === 1
  }, [deleteNotesFromDisk])

  return {
    deleteNoteFromDisk,
    deleteNotesFromDisk,
    pendingDeleteCount,
  }
}

function buildDeleteSuccessMessage(count: number): string {
  return count === 1 ? 'Note permanently deleted' : `${count} notes permanently deleted`
}

const FINAL_QUESTION: DeleteQuestion = {
  title: 'Delete permanently?',
  message: 'Delete permanently? This cannot be undone. You can recover it from Git history.',
}

const buildFinalBulkQuestion = (count: number): DeleteQuestion => ({
  title: `Delete ${count} ${count === 1 ? 'note' : 'notes'} permanently?`,
  message: `${count === 1 ? 'This note' : `These ${count} notes`} will be permanently deleted. This cannot be undone.`,
})

export function useDeleteActions(input: UseDeleteActionsInput) {
  const { trash } = input
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null)
  const {
    deleteNoteFromDisk,
    deleteNotesFromDisk,
    pendingDeleteCount,
  } = useDeleteRunner(input)

  const askBeforeDelete = useCallback((paths: string[], finalQuestion: DeleteQuestion) => {
    const ask = (question: DeleteQuestion) => setConfirmDelete({
      ...question,
      onConfirm: async () => {
        setConfirmDelete(null)
        await deleteNotesFromDisk(paths)
      },
    })
    if (!trash) return ask(finalQuestion)
    void trash.question(paths).then((question) => ask(question ?? finalQuestion))
  }, [deleteNotesFromDisk, trash])

  const handleDeleteNote = useCallback(async (path: string) => {
    askBeforeDelete([path], FINAL_QUESTION)
  }, [askBeforeDelete])

  const handleBulkDeletePermanently = useCallback((paths: string[]) => {
    askBeforeDelete(paths, buildFinalBulkQuestion(paths.length))
  }, [askBeforeDelete])

  return {
    confirmDelete,
    pendingDeleteCount,
    setConfirmDelete,
    deleteNoteFromDisk,
    handleDeleteNote,
    handleBulkDeletePermanently,
  }
}
