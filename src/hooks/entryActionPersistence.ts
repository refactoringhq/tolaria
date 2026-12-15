import type { VaultEntry } from '../types'
import type { ActionHistoryController, ActionHistoryEntry } from './useActionHistory'

export interface EntryActionStateDeps {
  updateEntry: (path: string, updates: Partial<VaultEntry>) => void
  handleUpdateFrontmatter: (path: string, key: string, value: string | number | boolean | string[], options?: { silent?: boolean }) => Promise<void>
  handleDeleteProperty: (path: string, key: string, options?: { silent?: boolean }) => Promise<void>
  onFrontmatterPersisted?: () => void
  actionHistory?: ActionHistoryController
}

export function recordEntryActionHistory(
  actionHistory: ActionHistoryController | undefined,
  entry: ActionHistoryEntry,
): (() => void) | undefined {
  return actionHistory?.record(entry)
}

export async function persistBooleanProperty(
  deps: Pick<EntryActionStateDeps, 'handleUpdateFrontmatter' | 'handleDeleteProperty' | 'onFrontmatterPersisted'>,
  path: string,
  key: string,
  enabled: boolean,
): Promise<void> {
  if (enabled) {
    await deps.handleUpdateFrontmatter(path, key, true, { silent: true })
  } else {
    await deps.handleDeleteProperty(path, key, { silent: true })
  }
  deps.onFrontmatterPersisted?.()
}

async function applyEntryBooleanState(
  deps: Pick<EntryActionStateDeps, 'updateEntry' | 'handleUpdateFrontmatter' | 'handleDeleteProperty' | 'onFrontmatterPersisted'>,
  path: string,
  key: string,
  patchKey: keyof Pick<VaultEntry, 'archived' | 'organized'>,
  enabled: boolean,
): Promise<void> {
  await persistBooleanProperty(deps, path, key, enabled)
  deps.updateEntry(path, { [patchKey]: enabled })
}

export function recordBooleanStateHistory(
  deps: Pick<EntryActionStateDeps, 'actionHistory' | 'updateEntry' | 'handleUpdateFrontmatter' | 'handleDeleteProperty' | 'onFrontmatterPersisted'>,
  params: {
    id: string
    label: string
    path: string
    key: string
    patchKey: keyof Pick<VaultEntry, 'archived' | 'organized'>
    before: boolean
    after: boolean
    waitForPersist?: Promise<void>
  },
): (() => void) | undefined {
  const applyState = async (enabled: boolean) => {
    await params.waitForPersist
    await applyEntryBooleanState(deps, params.path, params.key, params.patchKey, enabled)
  }

  return recordEntryActionHistory(deps.actionHistory, {
    id: params.id,
    label: params.label,
    path: params.path,
    undo: () => applyState(params.before),
    redo: () => applyState(params.after),
  })
}
