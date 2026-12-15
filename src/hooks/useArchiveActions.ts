import { useCallback, useMemo } from 'react'
import { trackEvent } from '../lib/telemetry'
import type { VaultEntry } from '../types'
import { persistBooleanProperty, recordBooleanStateHistory } from './entryActionPersistence'
import { type FrontmatterOpOptions, isMissingFrontmatterTargetError } from './frontmatterOps'
import type { ActionHistoryController } from './useActionHistory'

interface ArchiveActionDeps {
  entries: VaultEntry[]
  updateEntry: (path: string, updates: Partial<VaultEntry>) => void
  handleUpdateFrontmatter: (path: string, key: string, value: string | number | boolean | string[], options?: FrontmatterOpOptions) => Promise<void>
  handleDeleteProperty: (path: string, key: string, options?: FrontmatterOpOptions) => Promise<void>
  setToastMessage: (message: string | null) => void
  onFrontmatterPersisted?: () => void
  onBeforeAction?: (path: string) => Promise<void>
  actionHistory?: ActionHistoryController
}

interface ArchiveTransition {
  path: string
  before: boolean
  after: boolean
  eventName: string
  label: string
  toast: string
  rollbackToast: string
  rollbackLog: string
}

interface TransitionInput {
  path: string
  before: boolean
  after: boolean
}

function logOptimisticRollback(label: string, error: unknown): void {
  if (isMissingFrontmatterTargetError(error)) {
    console.warn(label, error)
    return
  }
  console.error(label, error)
}

async function archiveNote(deps: ArchiveActionDeps, path: string): Promise<void> {
  const entry = deps.entries.find((candidate) => candidate.path === path)
  await deps.onBeforeAction?.(path)
  await runArchiveTransition(deps, createArchiveTransition({ path, before: entry?.archived ?? false, after: true }))
}

async function unarchiveNote(deps: ArchiveActionDeps, path: string): Promise<void> {
  const entry = deps.entries.find((candidate) => candidate.path === path)
  await runArchiveTransition(deps, createArchiveTransition({ path, before: entry?.archived ?? true, after: false }))
}

function createArchiveTransition(input: TransitionInput): ArchiveTransition {
  return input.after
    ? {
        ...input,
        eventName: 'note_archived',
        label: 'Archive Note',
        toast: 'Note archived',
        rollbackToast: 'Failed to archive note — rolled back',
        rollbackLog: 'Optimistic archive rollback:',
      }
    : {
        ...input,
        eventName: 'note_unarchived',
        label: 'Unarchive Note',
        toast: 'Note unarchived',
        rollbackToast: 'Failed to unarchive note — rolled back',
        rollbackLog: 'Optimistic unarchive rollback:',
      }
}

async function runArchiveTransition(deps: ArchiveActionDeps, transition: ArchiveTransition): Promise<void> {
  deps.updateEntry(transition.path, { archived: transition.after })
  trackEvent(transition.eventName)
  deps.setToastMessage(transition.toast)
  const persistPromise = persistBooleanProperty(deps, transition.path, '_archived', transition.after)
  const cleanupHistory = recordBooleanStateHistory(deps, {
    id: `${transition.after ? 'archive' : 'unarchive'}:${transition.path}:${Date.now()}`,
    label: transition.label,
    path: transition.path,
    key: '_archived',
    patchKey: 'archived',
    before: transition.before,
    after: transition.after,
    waitForPersist: persistPromise,
  })
  try {
    await persistPromise
  } catch (error) {
    cleanupHistory?.()
    deps.updateEntry(transition.path, { archived: transition.before })
    deps.setToastMessage(transition.rollbackToast)
    logOptimisticRollback(transition.rollbackLog, error)
  }
}

export function useArchiveActions(options: ArchiveActionDeps) {
  const { entries, updateEntry, handleUpdateFrontmatter, handleDeleteProperty, setToastMessage, onFrontmatterPersisted, onBeforeAction, actionHistory } = options
  const deps = useMemo(() => ({ entries, updateEntry, handleUpdateFrontmatter, handleDeleteProperty, setToastMessage, onFrontmatterPersisted, onBeforeAction, actionHistory }), [entries, updateEntry, handleUpdateFrontmatter, handleDeleteProperty, setToastMessage, onFrontmatterPersisted, onBeforeAction, actionHistory])
  const handleArchiveNote = useCallback((path: string) => archiveNote(deps, path), [deps])
  const handleUnarchiveNote = useCallback((path: string) => unarchiveNote(deps, path), [deps])
  return { handleArchiveNote, handleUnarchiveNote }
}
