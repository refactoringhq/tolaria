import { useCallback, useMemo } from 'react'
import type { AppLocale } from '../lib/i18n'
import { trackEvent } from '../lib/telemetry'
import type { VaultEntry } from '../types'
import { findTypeDefinition } from '../utils/typeDefinitions'
import { persistBooleanProperty, recordBooleanStateHistory, recordEntryActionHistory } from './entryActionPersistence'
import type { FrontmatterOpOptions } from './frontmatterOps'
import { reorderTypeSections as reorderTypeSectionEntries } from './reorderTypeSections'
import type { ActionHistoryController } from './useActionHistory'
import { useArchiveActions } from './useArchiveActions'
import { useReorderFavoritesAction } from './useReorderFavorites'

interface EntryActionsConfig {
  entries: VaultEntry[]
  locale?: AppLocale
  updateEntry: (path: string, updates: Partial<VaultEntry>) => void
  handleUpdateFrontmatter: (
    path: string,
    key: string,
    value: string | number | boolean | string[],
    options?: FrontmatterOpOptions,
  ) => Promise<void>
  handleDeleteProperty: (path: string, key: string, options?: FrontmatterOpOptions) => Promise<void>
  setToastMessage: (msg: string | null) => void
  createTypeEntry: (typeName: string) => Promise<VaultEntry>
  onFrontmatterPersisted?: () => void
  /** Called before trash/archive to flush unsaved editor content to disk. */
  onBeforeAction?: (path: string) => Promise<void>
  actionHistory?: ActionHistoryController
}

type TypeActionDeps = Pick<
  EntryActionsConfig,
  | 'entries'
  | 'locale'
  | 'updateEntry'
  | 'handleUpdateFrontmatter'
  | 'handleDeleteProperty'
  | 'setToastMessage'
  | 'createTypeEntry'
  | 'onFrontmatterPersisted'
>

type EntryStateActionDeps = Pick<
  EntryActionsConfig,
  | 'entries'
  | 'updateEntry'
  | 'handleUpdateFrontmatter'
  | 'handleDeleteProperty'
  | 'setToastMessage'
  | 'onFrontmatterPersisted'
  | 'actionHistory'
>
type FavoriteActionDeps = Pick<
  EntryActionsConfig,
  | 'updateEntry'
  | 'handleUpdateFrontmatter'
  | 'handleDeleteProperty'
  | 'setToastMessage'
  | 'onFrontmatterPersisted'
  | 'actionHistory'
>

type FavoriteState = Pick<VaultEntry, 'favorite' | 'favoriteIndex'>
type FavoriteReplay = (path: string, favorite: boolean, favoriteIndex: number | null) => Promise<void>

interface FavoriteTransition {
  path: string
  action: 'favorite' | 'unfavorite'
  eventName: string
  label: string
  before: FavoriteState
  after: FavoriteState
  rollback: FavoriteState
  rollbackToast: string
}

interface StateTransitionInput {
  path: string
  before: boolean
  after: boolean
}

interface CustomizeTypeArgs {
  typeName: string
  icon: string
  color: string
}

interface UpdateTypeTemplateArgs {
  typeName: string
  template: string
}

interface RenameTypeSectionArgs {
  typeName: string
  label: string
}

async function findOrCreateType(
  deps: Pick<TypeActionDeps, 'entries' | 'createTypeEntry'>,
  typeName: string,
  typeEntryPath?: string,
): Promise<VaultEntry | null> {
  const existingType = findTypeDefinition({
    entries: deps.entries,
    type: typeName,
    typeEntryPath,
  })
  if (existingType) return existingType
  if (typeEntryPath) return null
  try {
    return await deps.createTypeEntry(typeName)
  } catch {
    return null
  }
}

async function customizeTypeEntry(deps: TypeActionDeps, args: CustomizeTypeArgs): Promise<void> {
  const typeEntry = await findOrCreateType(deps, args.typeName)
  if (!typeEntry) return
  await deps.handleUpdateFrontmatter(typeEntry.path, 'icon', args.icon)
  await deps.handleUpdateFrontmatter(typeEntry.path, 'color', args.color)
  deps.updateEntry(typeEntry.path, { icon: args.icon, color: args.color })
  deps.onFrontmatterPersisted?.()
}

async function updateTypeTemplate(deps: TypeActionDeps, args: UpdateTypeTemplateArgs): Promise<void> {
  const typeEntry = await findOrCreateType(deps, args.typeName)
  if (!typeEntry) return
  await deps.handleUpdateFrontmatter(typeEntry.path, 'template', args.template)
  deps.updateEntry(typeEntry.path, { template: args.template || null })
  deps.onFrontmatterPersisted?.()
}

async function renameTypeSection(deps: TypeActionDeps, args: RenameTypeSectionArgs): Promise<void> {
  const typeEntry = await findOrCreateType(deps, args.typeName)
  if (!typeEntry) return
  const trimmed = args.label.trim()
  if (trimmed) {
    await deps.handleUpdateFrontmatter(typeEntry.path, 'sidebar label', trimmed)
  } else {
    await deps.handleDeleteProperty(typeEntry.path, 'sidebar label')
  }
  deps.updateEntry(typeEntry.path, { sidebarLabel: trimmed || null })
  deps.onFrontmatterPersisted?.()
}

async function toggleTypeVisibility(deps: TypeActionDeps, typeName: string, typeEntryPath?: string): Promise<void> {
  const typeEntry = await findOrCreateType(deps, typeName, typeEntryPath)
  if (!typeEntry) return
  if (typeEntry.visible === false) {
    await deps.handleDeleteProperty(typeEntry.path, 'visible')
    deps.updateEntry(typeEntry.path, { visible: null })
  } else {
    await deps.handleUpdateFrontmatter(typeEntry.path, 'visible', false)
    deps.updateEntry(typeEntry.path, { visible: false })
  }
  deps.onFrontmatterPersisted?.()
}

function useTypeActions(deps: TypeActionDeps) {
  const {
    entries,
    locale,
    updateEntry,
    handleUpdateFrontmatter,
    handleDeleteProperty,
    setToastMessage,
    createTypeEntry,
    onFrontmatterPersisted,
  } = deps
  const typeActionDeps = useMemo(
    () => ({
    entries,
    locale,
    updateEntry,
    handleUpdateFrontmatter,
    handleDeleteProperty,
    setToastMessage,
    createTypeEntry,
    onFrontmatterPersisted,
    }),
    [entries, locale, updateEntry, handleUpdateFrontmatter, handleDeleteProperty, setToastMessage, createTypeEntry, onFrontmatterPersisted],
  )

  const handleCustomizeType = useCallback(
    async (typeName: string, icon: string, color: string) => {
    await customizeTypeEntry(typeActionDeps, { typeName, icon, color })
    },
    [typeActionDeps],
  )

  const handleReorderSections = useCallback(
    async (orderedTypes: { typeName: string; order: number }[]) => {
    await reorderTypeSectionEntries(typeActionDeps, orderedTypes)
    },
    [typeActionDeps],
  )

  const handleUpdateTypeTemplate = useCallback(
    async (typeName: string, template: string) => {
    await updateTypeTemplate(typeActionDeps, { typeName, template })
    },
    [typeActionDeps],
  )

  const handleRenameSection = useCallback(
    async (typeName: string, label: string) => {
    await renameTypeSection(typeActionDeps, { typeName, label })
    },
    [typeActionDeps],
  )

  const handleToggleTypeVisibility = useCallback(
    async (typeName: string, typeEntryPath?: string) => {
    await toggleTypeVisibility(typeActionDeps, typeName, typeEntryPath)
    },
    [typeActionDeps],
  )

  return {
    handleCustomizeType,
    handleReorderSections,
    handleUpdateTypeTemplate,
    handleRenameSection,
    handleToggleTypeVisibility,
  }
}

function useApplyFavoriteState(deps: EntryStateActionDeps): FavoriteReplay {
  const { updateEntry, handleUpdateFrontmatter, handleDeleteProperty, onFrontmatterPersisted } = deps
  const applyFavoriteState = useCallback(
    async (path: string, favorite: boolean, favoriteIndex: number | null) => {
      if (favorite) {
        await handleUpdateFrontmatter(path, '_favorite', true, {
          silent: true,
        })
        await handleUpdateFrontmatter(path, '_favorite_index', favoriteIndex ?? 1, { silent: true })
      } else {
        await handleDeleteProperty(path, '_favorite', { silent: true })
        await handleDeleteProperty(path, '_favorite_index', { silent: true })
      }
      onFrontmatterPersisted?.()
      updateEntry(path, { favorite, favoriteIndex })
    },
    [handleDeleteProperty, handleUpdateFrontmatter, onFrontmatterPersisted, updateEntry],
  )
  return applyFavoriteState
}

async function toggleFavoriteEntry(
  entry: VaultEntry,
  entries: VaultEntry[],
  deps: FavoriteActionDeps,
  applyFavoriteState: FavoriteReplay,
): Promise<void> {
  const before = { favorite: entry.favorite, favoriteIndex: entry.favoriteIndex }
  if (entry.favorite) {
    await runFavoriteTransition(
      deps,
      {
        path: entry.path,
        action: 'unfavorite',
        eventName: 'note_unfavorited',
        label: 'Remove from Favorites',
        before,
        after: { favorite: false, favoriteIndex: null },
        rollback: { favorite: true, favoriteIndex: entry.favoriteIndex },
        rollbackToast: 'Failed to unfavorite — rolled back',
      },
      applyFavoriteState,
    )
    return
  }
  const newIndex = nextFavoriteIndex(entries)
  await runFavoriteTransition(
    deps,
    {
      path: entry.path,
      action: 'favorite',
      eventName: 'note_favorited',
      label: 'Add to Favorites',
      before,
      after: { favorite: true, favoriteIndex: newIndex },
      rollback: { favorite: false, favoriteIndex: null },
      rollbackToast: 'Failed to favorite — rolled back',
    },
    applyFavoriteState,
  )
}

function useFavoriteAction(deps: EntryStateActionDeps) {
  const { entries, updateEntry, handleUpdateFrontmatter, handleDeleteProperty, setToastMessage, onFrontmatterPersisted, actionHistory } = deps
  const applyFavoriteState = useApplyFavoriteState(deps)
  return useCallback(
    async (path: string) => {
      const entry = entries.find((candidate) => candidate.path === path)
      if (!entry) return
      await toggleFavoriteEntry(entry, entries, {
        handleUpdateFrontmatter,
        handleDeleteProperty,
        onFrontmatterPersisted,
        updateEntry,
        setToastMessage,
        actionHistory,
      }, applyFavoriteState)
    },
    [
      applyFavoriteState,
      entries,
      updateEntry,
      handleUpdateFrontmatter,
      handleDeleteProperty,
      setToastMessage,
      onFrontmatterPersisted,
      actionHistory,
    ],
  )
}

function nextFavoriteIndex(entries: VaultEntry[]): number {
  return (
    entries
    .filter((candidate) => candidate.favorite)
    .reduce((max, candidate) => Math.max(max, candidate.favoriteIndex ?? 0), 0) + 1
  )
}

async function runFavoriteTransition(
  deps: FavoriteActionDeps,
  transition: FavoriteTransition,
  applyFavoriteState: FavoriteReplay,
): Promise<void> {
  trackEvent(transition.eventName)
  deps.updateEntry(transition.path, transition.after)
  const persistPromise = persistFavoriteFrontmatter(deps, transition.path, transition.after)
  const cleanupHistory = recordFavoriteHistory(deps, transition, applyFavoriteState, persistPromise)
  try {
    await persistPromise
  } catch {
    cleanupHistory?.()
    deps.updateEntry(transition.path, transition.rollback)
    deps.setToastMessage(transition.rollbackToast)
  }
}

async function persistFavoriteFrontmatter(deps: FavoriteActionDeps, path: string, state: FavoriteState): Promise<void> {
  if (state.favorite) {
    await deps.handleUpdateFrontmatter(path, '_favorite', true, {
      silent: true,
    })
    await deps.handleUpdateFrontmatter(path, '_favorite_index', state.favoriteIndex ?? 1, { silent: true })
  } else {
    await deps.handleDeleteProperty(path, '_favorite', { silent: true })
    await deps.handleDeleteProperty(path, '_favorite_index', { silent: true })
  }
  deps.onFrontmatterPersisted?.()
}

function recordFavoriteHistory(
  deps: Pick<EntryStateActionDeps, 'actionHistory'>,
  transition: FavoriteTransition,
  applyFavoriteState: FavoriteReplay,
  waitForPersist: Promise<void>,
): (() => void) | undefined {
  const replay = async (state: FavoriteState) => {
    await waitForPersist
    await applyFavoriteState(transition.path, state.favorite, state.favoriteIndex)
  }

  return recordEntryActionHistory(deps.actionHistory, {
    id: `${transition.action}:${transition.path}:${Date.now()}`,
    label: transition.label,
    path: transition.path,
    undo: () => replay(transition.before),
    redo: () => replay(transition.after),
  })
}

function useOrganizedAction({
  entries,
  updateEntry,
  handleUpdateFrontmatter,
  handleDeleteProperty,
  setToastMessage,
  onFrontmatterPersisted,
  actionHistory,
}: EntryStateActionDeps) {
  return useCallback(
    async (path: string) => {
    const entry = entries.find((candidate) => candidate.path === path)
    if (!entry) return false
      return runOrganizedTransition(
        {
      entries,
      updateEntry,
      handleUpdateFrontmatter,
      handleDeleteProperty,
      setToastMessage,
      onFrontmatterPersisted,
      actionHistory,
        },
        { path, before: entry.organized, after: !entry.organized },
      )
    },
    [
    entries,
    handleDeleteProperty,
    handleUpdateFrontmatter,
    onFrontmatterPersisted,
    actionHistory,
    setToastMessage,
    updateEntry,
    ],
  )
}

async function runOrganizedTransition(deps: EntryStateActionDeps, transition: StateTransitionInput): Promise<boolean> {
  const action = createOrganizedTransition(transition)
  deps.updateEntry(transition.path, { organized: transition.after })
  trackEvent(action.eventName)
  const persistPromise = persistBooleanProperty(deps, transition.path, '_organized', transition.after)
  const cleanupHistory = recordBooleanStateHistory(deps, {
    id: `${action.idPrefix}:${transition.path}:${Date.now()}`,
    label: action.label,
    path: transition.path,
    key: '_organized',
    patchKey: 'organized',
    before: transition.before,
    after: transition.after,
    waitForPersist: persistPromise,
  })

  try {
    await persistPromise
    return true
  } catch {
    cleanupHistory?.()
    deps.updateEntry(transition.path, { organized: transition.before })
    deps.setToastMessage(action.rollbackToast)
    return false
  }
}

function createOrganizedTransition(transition: StateTransitionInput) {
  return transition.after
    ? {
      idPrefix: 'organize',
      eventName: 'note_organized',
      label: 'Mark as Organized',
      rollbackToast: 'Failed to organize — rolled back',
    }
    : {
      idPrefix: 'unorganize',
      eventName: 'note_unorganized',
      label: 'Mark as Unorganized',
      rollbackToast: 'Failed to unorganize — rolled back',
    }
}

export function useEntryActions(config: EntryActionsConfig) {
  const archiveActions = useArchiveActions(config)
  const typeActions = useTypeActions(config)
  const handleToggleFavorite = useFavoriteAction(config)
  const handleToggleOrganized = useOrganizedAction(config)
  const handleReorderFavorites = useReorderFavoritesAction(config)

  return {
    ...archiveActions,
    ...typeActions,
    handleToggleFavorite,
    handleToggleOrganized,
    handleReorderFavorites,
  }
}
