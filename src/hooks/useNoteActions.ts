import { useCallback, useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import type { VaultEntry, VaultPropertyValue } from '../types'
import type { FrontmatterValue } from '../components/Inspector'
import { cacheNoteContent, useTabManagement } from './useTabManagement'
import {
  GITIGNORED_VISIBILITY_APPLIED_EVENT,
  type GitignoredVisibilityAppliedEvent,
} from '../lib/gitignoredVisibilityEvents'
import { resolveEntry, wikilinkHeadingParts } from '../utils/wikilink'
import { requestHeadingReveal } from '../utils/wikilinkHeadingNavigation'
import { canChangeVault, getVaultAccess } from '../lib/sharing/vaultAccess'
import { useNoteCreation } from './useNoteCreation'
import { useVaultHeadingRenameLinks } from './useVaultHeadingRenameLinks'
import {
  useNoteRename,
  performRename,
  loadNoteContent,
  renameToastMessage,
  reloadTabsAfterRename,
  reloadVaultAfterRename,
} from './useNoteRename'
import { runFrontmatterAndApply, type FrontmatterOpOptions } from './frontmatterOps'
import { findByNotePath, notePathFilename, notePathsMatch } from '../utils/notePathIdentity'
import type { VaultOption } from '../components/status-bar/types'
import { canonicalFrontmatterKey } from '../utils/systemMetadata'
import { useActionHistory, type ActionHistoryController, type ActionHistoryEntry } from './useActionHistory'

export interface NoteActionsConfig {
  addEntry: (entry: VaultEntry) => void
  removeEntry: (path: string) => void
  entries: VaultEntry[]
  flushBeforeNoteSwitch?: (path: string) => Promise<void>
  flushBeforeNoteMutation?: (path: string) => Promise<void>
  reloadVault?: () => Promise<unknown>
  setToastMessage: (msg: string | null) => void
  updateEntry: (path: string, patch: Partial<VaultEntry>) => void
  vaultPath: string
  defaultWorkspacePath?: string | null
  vaults?: readonly VaultOption[]
  addPendingSave?: (path: string) => void
  removePendingSave?: (path: string) => void
  trackUnsaved?: (path: string) => void
  clearUnsaved?: (path: string) => void
  unsavedPaths?: Set<string>
  markContentPending?: (path: string, content: string) => void
  onNewNotePersisted?: (path: string) => void
  replaceEntry?: (oldPath: string, patch: Partial<VaultEntry> & { path: string }) => void
  onPathRenamed?: (oldPath: string, newPath: string) => void
  /** Called when note loading proves the active vault path is no longer usable. */
  onMissingActiveVault?: (entry: VaultEntry, error: unknown) => void | Promise<void>
  /** Called after frontmatter is written to disk — used for live-reloading theme CSS vars. */
  onFrontmatterContentChanged?: (path: string, content: string) => void
  /** Called after a frontmatter mutation is fully persisted, including follow-up renames. */
  onFrontmatterPersisted?: () => void | Promise<void>
  /** Called for note-action owned disk writes so file watchers can ignore app-originated changes. */
  onInternalVaultWrite?: (path: string) => void
  /** Called after type files or type assignments change, so derived type surfaces can reload. */
  onTypeStateChanged?: () => void | Promise<void>
  /** Opens generated HTML in the system viewer without loading active content in Tolaria. */
  onOpenExternalFile?: (path: string) => void
}

function isTitleKey(key: string): boolean {
  return key.toLowerCase().replace(/\s+/g, '_') === 'title'
}

function safeString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function entryDisplayLabel(entry: VaultEntry): string {
  return safeString(entry.title).trim() || safeString(entry.filename).trim() || 'Note'
}

type RenamedPathMap = Map<string, string>

interface RenamedPathLookup {
  renamedPaths: RenamedPathMap
  path: string
}

interface RenamedPathUpdate {
  renamedPaths: RenamedPathMap
  oldPath: string
  newPath: string
}

interface FrontmatterSnapshotMutation {
  entries: readonly VaultEntry[]
  path: string
  key: string
}

function resolveLatestNotePath({ renamedPaths, path }: RenamedPathLookup): string {
  let current = path
  const visited = new Set<string>()

  while (!visited.has(current)) {
    visited.add(current)
    const next = renamedPaths.get(current)
    if (!next || next === current) return current
    current = next
  }

  return current
}

function trackRenamedNotePath({ renamedPaths, oldPath, newPath }: RenamedPathUpdate): void {
  if (notePathsMatch(oldPath, newPath)) return
  const latestPath = resolveLatestNotePath({ renamedPaths, path: newPath })
  for (const [trackedOldPath, trackedNewPath] of renamedPaths) {
    if (trackedNewPath === oldPath) renamedPaths.set(trackedOldPath, latestPath)
  }
  renamedPaths.set(oldPath, latestPath)
}

interface TitleRenameDeps {
  vaultPath: string
  tabsRef: React.MutableRefObject<{ entry: VaultEntry; content: string }[]>
  reloadVault?: () => Promise<unknown>
  replaceEntry?: (oldPath: string, patch: Partial<VaultEntry> & { path: string }) => void
  onPathRenamed?: (oldPath: string, newPath: string) => void
  setTabs: React.Dispatch<React.SetStateAction<{ entry: VaultEntry; content: string }[]>>
  activeTabPathRef: React.MutableRefObject<string | null>
  handleSwitchTab: (path: string) => void
  setToastMessage: (msg: string | null) => void
  updateTabContent: (path: string, content: string) => void
  onInternalVaultWrite?: (path: string) => void
}

interface FrontmatterCallbackParams {
  config: NoteActionsConfig
  path: string
  newContent: string | undefined
}

function applyFrontmatterCallbacks({ config, path, newContent }: FrontmatterCallbackParams): boolean {
  if (!newContent) return false
  config.onFrontmatterContentChanged?.(path, newContent)
  return true
}

interface RenameAfterTitleChangeParams {
  path: string
  newTitle: string
  deps: TitleRenameDeps
}

interface ApplyTitleRenamePathChangeParams {
  deps: TitleRenameDeps
  newPath: string
  newTitle: string
  path: string
}

function tabPathsExceptRenamed(
  tabs: { entry: VaultEntry; content: string }[],
  path: string,
  newPath: string,
): string[] {
  return tabs
    .filter((t) => !notePathsMatch(t.entry.path, path) && !notePathsMatch(t.entry.path, newPath))
    .map((t) => t.entry.path)
}

async function applyTitleRenamePathChange({
  deps,
  newPath,
  newTitle,
  path,
}: ApplyTitleRenamePathChangeParams): Promise<void> {
  const newFilename = notePathFilename(newPath)
  deps.onInternalVaultWrite?.(newPath)
  deps.onPathRenamed?.(path, newPath)
  deps.replaceEntry?.(path, {
    path: newPath,
    filename: newFilename,
    title: newTitle,
  } as Partial<VaultEntry> & { path: string })
  const newContent = await loadNoteContent({ path: newPath })
  deps.setTabs((prev) =>
    prev.map((t) =>
      notePathsMatch(t.entry.path, path)
        ? {
            entry: {
              ...t.entry,
              path: newPath,
              filename: newFilename,
              title: newTitle,
            },
            content: newContent,
          }
        : t,
    ),
  )
  if (notePathsMatch(deps.activeTabPathRef.current, path)) deps.handleSwitchTab(newPath)
  await reloadTabsAfterRename({
    tabPaths: tabPathsExceptRenamed(deps.tabsRef.current, path, newPath),
    updateTabContent: deps.updateTabContent,
  })
}

async function renameAfterTitleChange({ path, newTitle, deps }: RenameAfterTitleChangeParams): Promise<void> {
  const oldTitle = deps.tabsRef.current.find((t) => notePathsMatch(t.entry.path, path))?.entry.title
  deps.onInternalVaultWrite?.(path)
  const result = await performRename({
    path,
    newTitle,
    vaultPath: deps.vaultPath,
    oldTitle,
  })
  if (!notePathsMatch(result.new_path, path)) {
    await applyTitleRenamePathChange({
      path,
      newPath: result.new_path,
      newTitle,
      deps,
    })
  }
  await reloadVaultAfterRename(deps.reloadVault)
  deps.setToastMessage(renameToastMessage(result.updated_files, result.failed_updates ?? 0))
}

function shouldRenameOnTitleUpdate(key: string, value: FrontmatterValue): value is string {
  return isTitleKey(key) && typeof value === 'string' && value !== ''
}

function isTypeFieldKey(key: string): boolean {
  const normalized = key.trim().toLowerCase().replace(/\s+/g, '_')
  return normalized === 'type' || normalized === 'is_a'
}

async function notifyFrontmatterPersisted(config: NoteActionsConfig, key: string): Promise<void> {
  await config.onFrontmatterPersisted?.()
  if (isTypeFieldKey(key)) {
    await config.onTypeStateChanged?.()
  }
}

interface NavigateWikilinkParams {
  createNote: (target: string, sourceEntry?: VaultEntry) => Promise<boolean>
  entries: VaultEntry[]
  sourceEntry?: VaultEntry
  target: string
  selectNote: (entry: VaultEntry) => Promise<void>
}

function wikilinkDestination({ entries, sourceEntry, target }: Pick<NavigateWikilinkParams, 'entries' | 'sourceEntry' | 'target'>) {
  const { noteTarget, heading } = wikilinkHeadingParts(entries, target, sourceEntry)
  const found = noteTarget ? resolveEntry(entries, noteTarget, sourceEntry) : sourceEntry
  return { found, heading, noteTarget }
}

async function navigateWikilink({ createNote, entries, sourceEntry, target, selectNote }: NavigateWikilinkParams): Promise<void> {
  const { found, heading, noteTarget } = wikilinkDestination({ entries, sourceEntry, target })
  if (found) {
    await selectNote(found)
    if (heading) requestHeadingReveal({ path: found.path, heading })
    return
  }
  // Nobody creates notes in a vault they only read, or of which they only got a few notes (TOL-637).
  if (!noteTarget || !canChangeVault(getVaultAccess())) return
  console.warn(`Navigation target not found: ${target}`)
  await createNote(heading ? noteTarget : target, sourceEntry)
}

interface MaybeRenameAfterFrontmatterUpdateParams {
  path: string
  key: string
  value: FrontmatterValue
  deps: TitleRenameDeps
}

async function flushBeforeNoteMutation(
  path: string,
  flushBeforeMutation?: (path: string) => Promise<void>,
): Promise<boolean> {
  if (!flushBeforeMutation) return true

  try {
    await flushBeforeMutation(path)
    return true
  } catch {
    return false
  }
}

function activePathGuardAllowsMutation(
  path: string,
  activeTabPathRef: MutableRefObject<string | null>,
  options?: FrontmatterOpOptions,
): boolean {
  const requiredPath = options?.requireActivePath
  if (!requiredPath) return true
  return notePathsMatch(path, requiredPath) && notePathsMatch(activeTabPathRef.current, requiredPath)
}

async function maybeRenameAfterFrontmatterUpdate({
  path,
  key,
  value,
  deps,
}: MaybeRenameAfterFrontmatterUpdateParams): Promise<void> {
  if (!shouldRenameOnTitleUpdate(key, value)) return
  try {
    await renameAfterTitleChange({ path, newTitle: value, deps })
  } catch (err) {
    console.error('Failed to rename note after title change:', err)
  }
}

interface UpdateFrontmatterAndMaybeRenameParams {
  config: NoteActionsConfig
  deps: TitleRenameDeps
  key: string
  options?: FrontmatterOpOptions
  path: string
  runFrontmatterOp: RunFrontmatterOp
  value: FrontmatterValue
}

type RunFrontmatterOp = (
  op: 'update' | 'delete',
  path: string,
  key: string,
  value?: FrontmatterValue,
  options?: FrontmatterOpOptions,
) => Promise<string | undefined>

async function updateFrontmatterAndMaybeRename({
  config,
  deps,
  key,
  options,
  path,
  runFrontmatterOp,
  value,
}: UpdateFrontmatterAndMaybeRenameParams): Promise<boolean> {
  if (!activePathGuardAllowsMutation(path, deps.activeTabPathRef, options)) return false
  const canFlush = await flushBeforeNoteMutation(path, config.flushBeforeNoteMutation)
  if (!canFlush) return false
  if (!activePathGuardAllowsMutation(path, deps.activeTabPathRef, options)) return false

  config.onInternalVaultWrite?.(path)
  const newContent = await runFrontmatterOp('update', path, key, value, options)
  if (!applyFrontmatterCallbacks({ config, path, newContent })) return false

  await maybeRenameAfterFrontmatterUpdate({ path, key, value, deps })
  await notifyFrontmatterPersisted(config, key)
  return true
}

interface FrontmatterSnapshot {
  exists: boolean
  value?: FrontmatterValue
}

const ABSENT_FRONTMATTER: FrontmatterSnapshot = { exists: false }

function presentFrontmatter(value: FrontmatterValue | undefined): FrontmatterSnapshot {
  return value === undefined ? ABSENT_FRONTMATTER : { exists: true, value }
}

function propertyFrontmatterValue(value: VaultPropertyValue | undefined): FrontmatterValue | undefined {
  if (value === undefined) return undefined
  if (Array.isArray(value)) return value.map(String)
  return value
}

function presentStringList(values: readonly string[]): FrontmatterSnapshot {
  return values.length > 0 ? { exists: true, value: [...values] } : ABSENT_FRONTMATTER
}

function presentNullable(value: string | number | boolean | null | undefined): FrontmatterSnapshot {
  return value === null || value === undefined ? ABSENT_FRONTMATTER : { exists: true, value }
}

function presentNonEmptyString(value: string): FrontmatterSnapshot {
  return value ? { exists: true, value } : ABSENT_FRONTMATTER
}

function presentBooleanFlag(value: boolean): FrontmatterSnapshot {
  return value ? { exists: true, value: true } : ABSENT_FRONTMATTER
}

type FrontmatterSnapshotReader = (entry: VaultEntry) => FrontmatterSnapshot

const ENTRY_FRONTMATTER_SNAPSHOT_READERS = new Map<string, FrontmatterSnapshotReader>([
  ['title', (entry) => presentNonEmptyString(entry.title)],
  ['type', (entry) => presentNullable(entry.isA)],
  ['is_a', (entry) => presentNullable(entry.isA)],
  ['status', (entry) => presentNullable(entry.status)],
  ['color', (entry) => presentNullable(entry.color)],
  ['_icon', (entry) => presentNullable(entry.icon)],
  ['_sidebar_label', (entry) => presentNullable(entry.sidebarLabel)],
  ['aliases', (entry) => presentStringList(entry.aliases)],
  ['belongs_to', (entry) => presentStringList(entry.belongsTo)],
  ['related_to', (entry) => presentStringList(entry.relatedTo)],
  ['_archived', (entry) => presentBooleanFlag(entry.archived)],
  ['_order', (entry) => presentNullable(entry.order)],
  ['template', (entry) => presentNullable(entry.template)],
  ['_sort', (entry) => presentNullable(entry.sort)],
  ['view', (entry) => presentNullable(entry.view)],
  ['_width', (entry) => presentNullable(entry.noteWidth)],
  ['visible', (entry) => (entry.visible === false ? { exists: true, value: false } : ABSENT_FRONTMATTER)],
  ['_organized', (entry) => presentBooleanFlag(entry.organized)],
  ['_favorite', (entry) => presentBooleanFlag(entry.favorite)],
  ['_favorite_index', (entry) => presentNullable(entry.favoriteIndex)],
  ['_list_properties_display', (entry) => presentStringList(entry.listPropertiesDisplay)],
])

function frontmatterSnapshotFromProperties(
  properties: VaultEntry['properties'],
  canonicalKey: string,
): FrontmatterSnapshot {
  const propertyKey = Object.keys(properties).find((candidate) => canonicalFrontmatterKey(candidate) === canonicalKey)
  return presentFrontmatter(propertyFrontmatterValue(propertyKey ? properties[propertyKey] : undefined))
}

function frontmatterSnapshotFromEntry(entry: VaultEntry, key: string): FrontmatterSnapshot {
  const canonicalKey = canonicalFrontmatterKey(key)
  const readSnapshot = ENTRY_FRONTMATTER_SNAPSHOT_READERS.get(canonicalKey)
  return readSnapshot ? readSnapshot(entry) : frontmatterSnapshotFromProperties(entry.properties, canonicalKey)
}

function frontmatterSnapshotForMutation({ entries, path, key }: FrontmatterSnapshotMutation): FrontmatterSnapshot {
  const entry = findByNotePath(entries, path)
  return entry ? frontmatterSnapshotFromEntry(entry, key) : ABSENT_FRONTMATTER
}

function shouldRecordFrontmatterHistory(
  actionHistory: ActionHistoryController,
  options?: FrontmatterOpOptions,
): boolean {
  return !options?.silent && !actionHistory.isReplaying()
}

function buildTabManagementOptions(
  config: Pick<
    NoteActionsConfig,
    'flushBeforeNoteSwitch' | 'onMissingActiveVault' | 'reloadVault' | 'setToastMessage' | 'unsavedPaths'
  >,
) {
  const options: {
    beforeNavigate?: (fromPath: string, toPath: string) => Promise<void>
    hasUnsavedChanges: (path: string) => boolean
    onMissingActiveVault: (entry: VaultEntry, error: unknown) => void | Promise<void>
    onMissingNotePath: (entry: VaultEntry) => void
    onUnreadableNoteContent: (entry: VaultEntry) => void
  } = {
    hasUnsavedChanges: (path) => config.unsavedPaths?.has(path) ?? false,
    onMissingActiveVault: (entry, error) => {
      void config.onMissingActiveVault?.(entry, error)
    },
    onMissingNotePath: (entry) => {
      const label = entryDisplayLabel(entry)
      config.setToastMessage(`"${label}" could not be opened because its file is missing or moved.`)
      void config.reloadVault?.()
    },
    onUnreadableNoteContent: (entry) => {
      const label = entryDisplayLabel(entry)
      config.setToastMessage(`"${label}" could not be opened because it is not valid UTF-8 text.`)
    },
  }

  const flushBeforeNoteSwitch = config.flushBeforeNoteSwitch
  if (flushBeforeNoteSwitch) {
    options.beforeNavigate = (fromPath: string) => flushBeforeNoteSwitch(fromPath)
  }

  return options
}

function handleMissingFrontmatterTarget({
  activeTabPathRef,
  closeAllTabs,
  entries,
  path,
  reloadVault,
  setToastMessage,
}: {
  activeTabPathRef: MutableRefObject<string | null>
  closeAllTabs: () => void
  entries: VaultEntry[]
  path: string
  reloadVault?: () => Promise<unknown>
  setToastMessage: NoteActionsConfig['setToastMessage']
}) {
  const entry = findByNotePath(entries, path)
  const label = entry ? entryDisplayLabel(entry) : notePathFilename(path) || 'Note'
  if (notePathsMatch(activeTabPathRef.current, path)) closeAllTabs()
  setToastMessage(`"${label}" could not be opened because its file is missing or moved.`)
  void reloadVault?.()
}

function useGitignoredVisibilityTabCleanup({
  activeTabPathRef,
  closeAllTabs,
  setToastMessage,
}: {
  activeTabPathRef: React.MutableRefObject<string | null>
  closeAllTabs: () => void
  setToastMessage: (msg: string | null) => void
}) {
  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleVisibilityApplied = (event: Event) => {
      const { hide, visiblePaths } = (event as GitignoredVisibilityAppliedEvent).detail
      const activePath = activeTabPathRef.current
      if (!hide || !activePath || visiblePaths.some((path) => notePathsMatch(path, activePath))) return
      closeAllTabs()
      setToastMessage('Closed hidden Gitignored file')
    }

    window.addEventListener(GITIGNORED_VISIBILITY_APPLIED_EVENT, handleVisibilityApplied)
    return () => {
      window.removeEventListener(GITIGNORED_VISIBILITY_APPLIED_EVENT, handleVisibilityApplied)
    }
  }, [activeTabPathRef, closeAllTabs, setToastMessage])
}

interface FrontmatterActionHandlerOptions {
  config: NoteActionsConfig
  onPathRenamed?: (oldPath: string, newPath: string) => void
  resolvePath: (path: string) => string
  renameTabsRef: TitleRenameDeps['tabsRef']
  setTabs: React.Dispatch<React.SetStateAction<{ entry: VaultEntry; content: string }[]>>
  activeTabPathRef: React.MutableRefObject<string | null>
  handleSwitchTab: (path: string) => void
  setToastMessage: (msg: string | null) => void
  updateTabContent: (path: string, newContent: string) => void
  runFrontmatterOp: RunFrontmatterOp
  actionHistory: ActionHistoryController
}

interface FrontmatterHistoryOptions {
  actionHistory: ActionHistoryController
  config: NoteActionsConfig
  resolvePath: (path: string) => string
  runFrontmatterOp: RunFrontmatterOp
  titleRenameDeps: TitleRenameDeps
}

interface FrontmatterHistoryRecord {
  path: string
  key: string
  before: FrontmatterSnapshot
  after: FrontmatterSnapshot
  label: string
  options?: FrontmatterOpOptions
}

type RecordFrontmatterHistory = (record: FrontmatterHistoryRecord) => void

interface GuardedFrontmatterMutation {
  path: string
  key: string
  op: 'delete' | 'update'
  value?: FrontmatterValue
  options?: FrontmatterOpOptions
  label: string
  after: FrontmatterSnapshot
}

function frontmatterSnapshotBeforeMutation({
  entries,
  key,
  path,
  shouldRecordHistory,
}: {
  entries: VaultEntry[]
  key: string
  path: string
  shouldRecordHistory: boolean
}): FrontmatterSnapshot {
  return shouldRecordHistory ? frontmatterSnapshotForMutation({ entries, path, key }) : ABSENT_FRONTMATTER
}

async function guardedMutationMayRun(
  path: string,
  activeTabPathRef: MutableRefObject<string | null>,
  config: NoteActionsConfig,
  options?: FrontmatterOpOptions,
): Promise<boolean> {
  if (!activePathGuardAllowsMutation(path, activeTabPathRef, options)) return false
  const canFlush = await flushBeforeNoteMutation(path, config.flushBeforeNoteMutation)
  return canFlush && activePathGuardAllowsMutation(path, activeTabPathRef, options)
}

function useTitleRenameDeps({
  activeTabPathRef,
  config,
  handleSwitchTab,
  onPathRenamed,
  renameTabsRef,
  setTabs,
  setToastMessage,
  updateTabContent,
}: FrontmatterActionHandlerOptions): TitleRenameDeps {
  const { onInternalVaultWrite, reloadVault, replaceEntry, vaultPath } = config
  return useMemo(() => ({
    vaultPath,
    tabsRef: renameTabsRef,
    reloadVault,
    replaceEntry,
    onPathRenamed,
    setTabs,
    activeTabPathRef,
    handleSwitchTab,
    setToastMessage,
    updateTabContent,
    onInternalVaultWrite,
  }), [
    activeTabPathRef,
    handleSwitchTab,
    onInternalVaultWrite,
    onPathRenamed,
    reloadVault,
    renameTabsRef,
    replaceEntry,
    setTabs,
    setToastMessage,
    updateTabContent,
    vaultPath,
  ])
}

function useFrontmatterHistoryRecorder({
  actionHistory,
  config,
  resolvePath,
  runFrontmatterOp,
  titleRenameDeps,
}: FrontmatterHistoryOptions): RecordFrontmatterHistory {
  const applySnapshot = useCallback(
    async (path: string, key: string, snapshot: FrontmatterSnapshot, options?: FrontmatterOpOptions) => {
      const currentPath = resolvePath(path)
      const silentOptions = { ...options, silent: true }
      if (snapshot.exists) {
        await updateFrontmatterAndMaybeRename({
          config,
          deps: titleRenameDeps,
          path: currentPath,
          key,
          value: snapshot.value ?? null,
          options: silentOptions,
          runFrontmatterOp,
        })
        return
      }

      config.onInternalVaultWrite?.(currentPath)
      const newContent = await runFrontmatterOp('delete', currentPath, key, undefined, silentOptions)
      if (!applyFrontmatterCallbacks({ config, path: currentPath, newContent })) return
      await notifyFrontmatterPersisted(config, key)
    },
    [config, resolvePath, runFrontmatterOp, titleRenameDeps],
  )

  return useCallback(
    ({ path, key, before, after, label, options }: FrontmatterHistoryRecord) => {
      actionHistory.record({
        label,
        path,
        undo: () => applySnapshot(path, key, before, options),
        redo: () => applySnapshot(path, key, after, options),
      })
    },
    [actionHistory, applySnapshot],
  )
}

function useGuardedFrontmatterMutation(
  { actionHistory, config, resolvePath, runFrontmatterOp, titleRenameDeps }: FrontmatterHistoryOptions,
  recordFrontmatterHistory: RecordFrontmatterHistory,
) {
  return useCallback(
    async ({ path, key, op, value, options, label, after }: GuardedFrontmatterMutation) => {
      const currentPath = resolvePath(path)
      const shouldRecordHistory = shouldRecordFrontmatterHistory(actionHistory, options)
      const before = frontmatterSnapshotBeforeMutation({ entries: config.entries, path: currentPath, key, shouldRecordHistory })
      if (!(await guardedMutationMayRun(currentPath, titleRenameDeps.activeTabPathRef, config, options))) return

      config.onInternalVaultWrite?.(currentPath)
      const newContent = await runFrontmatterOp(op, currentPath, key, value, options)
      if (!applyFrontmatterCallbacks({ config, path: currentPath, newContent })) return
      await notifyFrontmatterPersisted(config, key)
      if (shouldRecordHistory) {
        recordFrontmatterHistory({ path: currentPath, key, before, after, label, options })
      }
    },
    [actionHistory, config, recordFrontmatterHistory, resolvePath, runFrontmatterOp, titleRenameDeps],
  )
}

function useFrontmatterActionHandlers(functionOptions: FrontmatterActionHandlerOptions) {
  const { config, resolvePath, runFrontmatterOp, actionHistory } = functionOptions
  const titleRenameDeps = useTitleRenameDeps(functionOptions)
  const historyOptions = { actionHistory, config, resolvePath, runFrontmatterOp, titleRenameDeps }
  const recordFrontmatterHistory = useFrontmatterHistoryRecorder(historyOptions)
  const mutateFrontmatter = useGuardedFrontmatterMutation(historyOptions, recordFrontmatterHistory)

  const handleUpdateFrontmatter = useCallback(
    async (path: string, key: string, value: FrontmatterValue, options?: FrontmatterOpOptions) => {
      const currentPath = resolvePath(path)
      const shouldRecordHistory = shouldRecordFrontmatterHistory(actionHistory, options)
      const before = frontmatterSnapshotBeforeMutation({ entries: config.entries, path: currentPath, key, shouldRecordHistory })
      const updated = await updateFrontmatterAndMaybeRename({
        config,
        deps: titleRenameDeps,
        path: currentPath,
        key,
        value,
        options,
        runFrontmatterOp,
      })
      if (updated && shouldRecordHistory) {
        recordFrontmatterHistory({ path: currentPath, key, before, after: { exists: true, value }, label: `Update ${key}`, options })
      }
    },
    [actionHistory, config, recordFrontmatterHistory, resolvePath, runFrontmatterOp, titleRenameDeps],
  )

  const handleDeleteProperty = useCallback(
    (path: string, key: string, options?: FrontmatterOpOptions) => mutateFrontmatter({
      path, key, op: 'delete', options, label: `Delete ${key}`, after: ABSENT_FRONTMATTER,
    }),
    [mutateFrontmatter],
  )

  const handleAddProperty = useCallback(
    (path: string, key: string, value: FrontmatterValue, options?: FrontmatterOpOptions) => mutateFrontmatter({
      path, key, op: 'update', value, options, label: `Update ${key}`, after: { exists: true, value },
    }),
    [mutateFrontmatter],
  )

  return {
    handleUpdateFrontmatter,
    handleDeleteProperty,
    handleAddProperty,
  }
}

function useFrontmatterRunner({
  activeTabPathRef,
  closeAllTabs,
  entries,
  reloadVault,
  setToastMessage,
  updateEntry,
  updateTabContent,
}: {
  activeTabPathRef: MutableRefObject<string | null>
  closeAllTabs: () => void
  entries: VaultEntry[]
  reloadVault?: () => Promise<unknown>
  setToastMessage: NoteActionsConfig['setToastMessage']
  updateEntry: NoteActionsConfig['updateEntry']
  updateTabContent: (path: string, newContent: string) => void
}): RunFrontmatterOp {
  return useCallback(
    (op, path, key, value, options) =>
      runFrontmatterAndApply({
      op,
      path,
      key,
      value,
      callbacks: {
        cacheContent: cacheNoteContent,
        updateTab: updateTabContent,
        updateEntry,
        toast: setToastMessage,
        getEntry: (p) => findByNotePath(entries, p),
          onMissingNotePath: (p) =>
            handleMissingFrontmatterTarget({
          activeTabPathRef,
          closeAllTabs,
          entries,
          path: p,
          reloadVault,
          setToastMessage,
        }),
        shouldApply: (p) => activePathGuardAllowsMutation(p, activeTabPathRef, options),
      },
      options,
    }),
    [activeTabPathRef, closeAllTabs, entries, reloadVault, setToastMessage, updateEntry, updateTabContent],
  )
}

function useRenamedNotePathResolver(onPathRenamed?: (oldPath: string, newPath: string) => void) {
  const renamedPathsRef = useRef<RenamedPathMap>(new Map())
  const handlePathRenamed = useCallback(
    (oldPath: string, newPath: string) => {
      trackRenamedNotePath({
        renamedPaths: renamedPathsRef.current,
        oldPath,
        newPath,
      })
    onPathRenamed?.(oldPath, newPath)
    },
    [onPathRenamed],
  )
  const resolveActionPath = useCallback(
    (path: string) =>
      resolveLatestNotePath({
    renamedPaths: renamedPathsRef.current,
    path,
      }),
    [],
  )

  return { handlePathRenamed, resolveActionPath }
}

interface NoteActionsResultParts {
  actionHistory: ActionHistoryController
  creation: ReturnType<typeof useNoteCreation>
  frontmatterActions: ReturnType<typeof useFrontmatterActionHandlers>
  handleNavigateWikilink: (target: string) => void
  handleSelectNote: (entry: VaultEntry) => Promise<void>
  rename: ReturnType<typeof useNoteRename>
  tabMgmt: ReturnType<typeof useTabManagement>
}

function buildNoteActionsResult({
  actionHistory,
  creation,
  frontmatterActions,
  handleNavigateWikilink,
  handleSelectNote,
  rename,
  tabMgmt,
}: NoteActionsResultParts) {
  return {
    ...tabMgmt,
    handleSelectNote,
    handleNavigateWikilink,
    handleCreateNote: creation.handleCreateNote,
    handleCreateNoteImmediate: creation.handleCreateNoteImmediate,
    handleCreateNoteForRelationship: creation.handleCreateNoteForRelationship,
    handleCreateType: creation.handleCreateType,
    createTypeEntrySilent: creation.createTypeEntrySilent,
    handleUpdateFrontmatter: frontmatterActions.handleUpdateFrontmatter,
    handleDeleteProperty: frontmatterActions.handleDeleteProperty,
    handleAddProperty: frontmatterActions.handleAddProperty,
    handleRenameNote: rename.handleRenameNote,
    handleRenameFilename: rename.handleRenameFilename,
    handleMoveNoteToFolder: rename.handleMoveNoteToFolder,
    handleMoveNoteToWorkspace: rename.handleMoveNoteToWorkspace,
    actionHistory,
    canUndo: actionHistory.canUndo,
    canRedo: actionHistory.canRedo,
    undoLabel: actionHistory.undoLabel,
    redoLabel: actionHistory.redoLabel,
    handleUndo: actionHistory.undo,
    handleRedo: actionHistory.redo,
  }
}

function useNoteSelectionState(
  config: Pick<NoteActionsConfig, 'entries' | 'setToastMessage'>,
  tabMgmt: ReturnType<typeof useTabManagement>,
) {
  const { entries, setToastMessage } = config
  const { activeTabPathRef, handleSelectNote: selectNote } = tabMgmt
  const handleSelectNote = useCallback(
    async (entry: VaultEntry) => selectNote(entry),
    [selectNote],
  )
  const revealActionHistoryTarget = useCallback(
    async (item: ActionHistoryEntry) => {
      const { path } = item
      if (!path || activeTabPathRef.current === path) return
      const entry = entries.find((candidate) => notePathsMatch(candidate.path, path))
      if (!entry) {
        setToastMessage('Cannot undo action because the note is no longer available')
        throw new Error(`Action history target is unavailable: ${path}`)
      }
      await handleSelectNote(entry)
    },
    [activeTabPathRef, entries, handleSelectNote, setToastMessage],
  )
  const actionHistory = useActionHistory({
    onRevealTarget: revealActionHistoryTarget,
    onToast: setToastMessage,
  })
  return { actionHistory, handleSelectNote }
}

function useTabContentUpdater(setTabs: ReturnType<typeof useTabManagement>['setTabs']) {
  return useCallback((path: string, newContent: string) => {
    setTabs((previous) => {
      let changed = false
      const next = previous.map((tab) => {
        if (!notePathsMatch(tab.entry.path, path) || tab.content === newContent) return tab
        changed = true
        return { ...tab, content: newContent }
      })
      return changed ? next : previous
    })
  }, [setTabs])
}

function useConfiguredNoteRename({
  config,
  handlePathRenamed,
  tabMgmt,
  updateTabContent,
}: {
  config: NoteActionsConfig
  handlePathRenamed: (oldPath: string, newPath: string) => void
  tabMgmt: ReturnType<typeof useTabManagement>
  updateTabContent: (path: string, content: string) => void
}) {
  return useNoteRename(
    {
      entries: config.entries,
      setToastMessage: config.setToastMessage,
      reloadVault: config.reloadVault,
      onPathRenamed: handlePathRenamed,
    },
    {
      tabs: tabMgmt.tabs,
      setTabs: tabMgmt.setTabs,
      activeTabPathRef: tabMgmt.activeTabPathRef,
      handleSwitchTab: tabMgmt.handleSwitchTab,
      updateTabContent,
    },
  )
}

function useWikilinkNavigation({
  creation,
  entries,
  handleSelectNote,
  tabMgmt,
}: {
  creation: ReturnType<typeof useNoteCreation>
  entries: VaultEntry[]
  handleSelectNote: (entry: VaultEntry) => Promise<void>
  tabMgmt: ReturnType<typeof useTabManagement>
}) {
  return useCallback(
    (target: string) => navigateWikilink({
      createNote: creation.handleCreateNoteFromWikilink,
      entries,
      sourceEntry: tabMgmt.tabs.find((tab) => notePathsMatch(tab.entry.path, tabMgmt.activeTabPath))?.entry,
      target,
      selectNote: handleSelectNote,
    }),
    [creation.handleCreateNoteFromWikilink, entries, handleSelectNote, tabMgmt.activeTabPath, tabMgmt.tabs],
  )
}

export function useNoteActions(config: NoteActionsConfig) {
  const { entries, setToastMessage, updateEntry } = config
  const { handlePathRenamed, resolveActionPath } = useRenamedNotePathResolver(config.onPathRenamed)
  const tabMgmt = useTabManagement(buildTabManagementOptions(config))
  const { actionHistory, handleSelectNote } = useNoteSelectionState(config, tabMgmt)
  useGitignoredVisibilityTabCleanup({
    activeTabPathRef: tabMgmt.activeTabPathRef,
    closeAllTabs: tabMgmt.closeAllTabs,
    setToastMessage,
  })
  const updateTabContent = useTabContentUpdater(tabMgmt.setTabs)
  const creation = useNoteCreation(config, { openTabWithContent: tabMgmt.openTabWithContent })
  const rename = useConfiguredNoteRename({ config, handlePathRenamed, tabMgmt, updateTabContent })
  const handleNavigateWikilink = useWikilinkNavigation({ creation, entries, handleSelectNote, tabMgmt })
  useVaultHeadingRenameLinks({ ...config, activePath: tabMgmt.activeTabPath, updateTabContent })
  const runFrontmatterOp = useFrontmatterRunner({
    activeTabPathRef: tabMgmt.activeTabPathRef,
    closeAllTabs: tabMgmt.closeAllTabs,
    entries,
    reloadVault: config.reloadVault,
    setToastMessage,
    updateEntry,
    updateTabContent,
  })
  const frontmatterActions = useFrontmatterActionHandlers({
    config,
    onPathRenamed: handlePathRenamed,
    resolvePath: resolveActionPath,
    renameTabsRef: rename.tabsRef,
    setTabs: tabMgmt.setTabs,
    activeTabPathRef: tabMgmt.activeTabPathRef,
    handleSwitchTab: tabMgmt.handleSwitchTab,
    setToastMessage,
    updateTabContent,
    runFrontmatterOp,
    actionHistory,
  })

  return buildNoteActionsResult({
    actionHistory,
    creation,
    frontmatterActions,
    handleNavigateWikilink,
    handleSelectNote,
    rename,
    tabMgmt,
  })
}
