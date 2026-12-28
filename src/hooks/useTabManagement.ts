import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { VaultEntry } from '../types'
import {
  beginNoteOpenTrace,
  failNoteOpenTrace,
  finishNoteOpenTrace,
  markNoteOpenTrace,
} from '../utils/noteOpenPerformance'
import {
  cacheNoteContent as cacheNoteContentInMemory,
  clearNoteContentCache,
  getCachedNoteContentEntry,
  hasResolvedCachedContent,
  isNoActiveVaultSelectedError,
  isUnreadableNoteContentError,
  loadContentForOpen,
  NOTE_CONTENT_CACHE_LIMIT,
  NOTE_CONTENT_CACHE_MAX_BYTES,
  NOTE_CONTENT_ENTRY_MAX_BYTES,
  NOTE_CONTENT_PREFETCH_CONCURRENCY,
  prefetchNoteContent as prefetchNoteContentInMemory,
  type NoteContentRequestOptions,
} from './noteContentCache'
import { clearParsedNoteBlockCache } from './editorParsedBlockCache'
import { closeDeletedNote } from '../lib/deletedNotes/deletedNotesStore'
import { notePathsMatch } from '../utils/notePathIdentity'
import { normalizeVaultEntry } from '../utils/vaultMetadataNormalization'

interface Tab {
  entry: VaultEntry
  content: string
}

export {
  NOTE_CONTENT_CACHE_LIMIT,
  NOTE_CONTENT_CACHE_MAX_BYTES,
  NOTE_CONTENT_ENTRY_MAX_BYTES,
  NOTE_CONTENT_PREFETCH_CONCURRENCY,
}

export function prefetchNoteContent(target: string | VaultEntry, options?: NoteContentRequestOptions): void {
  prefetchNoteContentInMemory(target, options)
}

export function cacheNoteContent(
  path: string,
  content: string,
  entry?: VaultEntry,
  options?: NoteContentRequestOptions,
): void {
  cacheNoteContentInMemory(path, content, entry, options)
}

/** Clear note-open caches. Call on vault reload to prevent stale content. */
export function clearPrefetchCache(): void {
  clearNoteContentCache()
  clearParsedNoteBlockCache()
}

export type { Tab }

interface TabManagementOptions {
  beforeNavigate?: (fromPath: string, toPath: string) => Promise<void>
  hasUnsavedChanges?: (path: string) => boolean
  onMissingActiveVault?: (entry: VaultEntry, error: unknown) => void | Promise<void>
  onMissingNotePath?: (entry: VaultEntry, error: unknown) => void | Promise<void>
  onUnreadableNoteContent?: (entry: VaultEntry, error: unknown) => void | Promise<void>
}

interface NavigateToEntryOptions {
  entry: VaultEntry
  sourceEntry?: VaultEntry
  forceReload?: boolean
  navSeqRef: React.MutableRefObject<number>
  tabsRef: React.MutableRefObject<Tab[]>
  activeTabPathRef: React.MutableRefObject<string | null>
  setTabs: React.Dispatch<React.SetStateAction<Tab[]>>
  setActiveTabPath: React.Dispatch<React.SetStateAction<string | null>>
  hasUnsavedChanges?: (path: string) => boolean
  onMissingActiveVault?: (entry: VaultEntry, error: unknown) => void | Promise<void>
  onMissingNotePath?: (entry: VaultEntry, error: unknown) => void | Promise<void>
  onUnreadableNoteContent?: (entry: VaultEntry, error: unknown) => void | Promise<void>
}

function syncActiveTabPath(
  activeTabPathRef: React.MutableRefObject<string | null>,
  setActiveTabPath: React.Dispatch<React.SetStateAction<string | null>>,
  path: string | null,
) {
  activeTabPathRef.current = path
  setActiveTabPath(path)
}

function resetRequestedPathIfStillPending(
  requestedActiveTabPathRef: React.MutableRefObject<string | null>,
  activeTabPathRef: React.MutableRefObject<string | null>,
  pendingPath: string,
) {
  if (requestedActiveTabPathRef.current === pendingPath) {
    requestedActiveTabPathRef.current = activeTabPathRef.current
  }
}

function setSingleTab(
  tabsRef: React.MutableRefObject<Tab[]>,
  setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
  nextTab: Tab,
) {
  tabsRef.current = [nextTab]
  setTabs([nextTab])
}

function clearTabs(
  tabsRef: React.MutableRefObject<Tab[]>,
  setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
) {
  tabsRef.current = []
  setTabs([])
}

function normalizeOpenEntry(entry: VaultEntry): VaultEntry | null {
  const path = typeof entry.path === 'string' ? entry.path.trim() : ''
  if (!path) return null
  return normalizeVaultEntry({ ...entry, path })
}

function callbackEntryForLoadFailure(entry: VaultEntry, sourceEntry?: VaultEntry): VaultEntry {
  return sourceEntry ? { ...sourceEntry, path: entry.path } : entry
}

function isAlreadyViewingPath(
  tabsRef: React.MutableRefObject<Tab[]>,
  activeTabPathRef: React.MutableRefObject<string | null>,
  path: string,
) {
  return notePathsMatch(activeTabPathRef.current, path)
    || tabsRef.current.some((tab) => notePathsMatch(tab.entry.path, path))
}

function startEntryNavigation(options: {
  entry: VaultEntry
  navSeqRef: React.MutableRefObject<number>
  activeTabPathRef: React.MutableRefObject<string | null>
  setActiveTabPath: React.Dispatch<React.SetStateAction<string | null>>
}) {
  const {
    entry,
    navSeqRef,
    activeTabPathRef,
    setActiveTabPath,
  } = options

  const seq = ++navSeqRef.current
  const cachedEntry = getCachedNoteContentEntry(entry.path)
  syncActiveTabPath(activeTabPathRef, setActiveTabPath, entry.path)
  if (hasResolvedCachedContent(cachedEntry)) {
    markNoteOpenTrace(entry.path, 'cacheReady')
  }

  return { seq, cachedEntry }
}

function openBinaryEntry(options: {
  entry: VaultEntry
  navSeqRef: React.MutableRefObject<number>
  tabsRef: React.MutableRefObject<Tab[]>
  activeTabPathRef: React.MutableRefObject<string | null>
  setTabs: React.Dispatch<React.SetStateAction<Tab[]>>
  setActiveTabPath: React.Dispatch<React.SetStateAction<string | null>>
}) {
  const {
    entry,
    navSeqRef,
    tabsRef,
    activeTabPathRef,
    setTabs,
    setActiveTabPath,
  } = options

  navSeqRef.current += 1
  syncActiveTabPath(activeTabPathRef, setActiveTabPath, entry.path)
  setSingleTab(tabsRef, setTabs, { entry, content: '' })
  finishNoteOpenTrace(entry.path)
}

function isMissingNotePathError(error: unknown): boolean {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : String(error)
  return /does not exist|not found|enoent/i.test(message)
}

function shouldApplyLoadedEntry(options: {
  seq: number
  navSeqRef: React.MutableRefObject<number>
  content: string
  forceReload: boolean
  activeTabPathRef: React.MutableRefObject<string | null>
  tabsRef: React.MutableRefObject<Tab[]>
  path: string
}) {
  const {
    seq,
    navSeqRef,
    content,
    forceReload,
    activeTabPathRef,
    tabsRef,
    path,
  } = options

  if (navSeqRef.current !== seq) return false
  if (forceReload) return true
  if (!notePathsMatch(activeTabPathRef.current, path)) return true
  const openTab = tabsRef.current.find((tab) => notePathsMatch(tab.entry.path, path))
  return !openTab || openTab.content !== content
}

type EntryLoadFailureKind =
  | 'missing-active-vault'
  | 'missing-path'
  | 'unreadable-content'
  | 'load-failed'

type RecoverableEntryLoadFailureKind = Exclude<EntryLoadFailureKind, 'load-failed'>

function getEntryLoadFailureKind(error: unknown): EntryLoadFailureKind {
  if (isNoActiveVaultSelectedError(error)) return 'missing-active-vault'
  if (isMissingNotePathError(error)) return 'missing-path'
  if (isUnreadableNoteContentError(error)) return 'unreadable-content'
  return 'load-failed'
}

type EntryFailureCallback = (entry: VaultEntry, error: unknown) => void | Promise<void>

interface EntryFailureCallbacks {
  onMissingActiveVault?: EntryFailureCallback
  onMissingNotePath?: EntryFailureCallback
  onUnreadableNoteContent?: EntryFailureCallback
}

interface TabSelectionRefs {
  tabsRef: React.MutableRefObject<Tab[]>
  activeTabPathRef: React.MutableRefObject<string | null>
  setTabs: React.Dispatch<React.SetStateAction<Tab[]>>
  setActiveTabPath: React.Dispatch<React.SetStateAction<string | null>>
}

function resetFailedEntrySelection(options: TabSelectionRefs) {
  const { tabsRef, activeTabPathRef, setTabs, setActiveTabPath } = options
  clearTabs(tabsRef, setTabs)
  syncActiveTabPath(activeTabPathRef, setActiveTabPath, null)
}

function runEntryFailureCallback(options: {
  callback?: EntryFailureCallback
  entry: VaultEntry
  error: unknown
  warning: string
}) {
  const { callback, entry, error, warning } = options
  Promise.resolve(callback?.(entry, error)).catch((callbackError) => {
    console.warn(warning, callbackError)
  })
}

function recoverableFailureHandler(
  kind: RecoverableEntryLoadFailureKind,
  callbacks: EntryFailureCallbacks,
): { callback?: EntryFailureCallback, warning: string } {
  switch (kind) {
    case 'missing-active-vault':
      return { callback: callbacks.onMissingActiveVault, warning: 'Failed to handle missing active vault:' }
    case 'missing-path':
      return { callback: callbacks.onMissingNotePath, warning: 'Failed to handle missing note path:' }
    default:
      return { callback: callbacks.onUnreadableNoteContent, warning: 'Failed to handle unreadable note content:' }
  }
}

interface EntryLoadFailureContext extends TabSelectionRefs, EntryFailureCallbacks {
  entry: VaultEntry
  callbackEntry: VaultEntry
  error: unknown
}

function handleRecoverableEntryLoadFailure(
  kind: RecoverableEntryLoadFailureKind,
  options: EntryLoadFailureContext,
) {
  const { entry, callbackEntry, error } = options

  if (kind === 'missing-active-vault') {
    clearPrefetchCache()
  }

  resetFailedEntrySelection(options)
  failNoteOpenTrace(entry.path, kind)

  const { callback, warning } = recoverableFailureHandler(kind, options)
  runEntryFailureCallback({
    callback,
    entry: callbackEntry,
    error,
    warning,
  })
}

function handleEntryLoadFailure(options: EntryLoadFailureContext & {
  seq: number
  navSeqRef: React.MutableRefObject<number>
}) {
  const { entry, seq, navSeqRef, error } = options

  console.warn('Failed to load note content:', error)
  if (navSeqRef.current !== seq) return

  const failureKind = getEntryLoadFailureKind(error)
  if (failureKind !== 'load-failed') {
    handleRecoverableEntryLoadFailure(failureKind, options)
    return
  }

  resetFailedEntrySelection(options)
  failNoteOpenTrace(entry.path, 'load-failed')
}

function reopenAlreadyViewingEntry({
  entry,
  tabsRef,
  activeTabPathRef,
  setActiveTabPath,
  hasUnsavedChanges,
}: Pick<NavigateToEntryOptions, 'entry' | 'tabsRef' | 'activeTabPathRef' | 'setActiveTabPath' | 'hasUnsavedChanges'>): boolean {
  if (!isAlreadyViewingPath(tabsRef, activeTabPathRef, entry.path)) return false
  if (!hasUnsavedChanges?.(entry.path)) return false
  syncActiveTabPath(activeTabPathRef, setActiveTabPath, entry.path)
  finishNoteOpenTrace(entry.path)
  return true
}

async function loadTextEntry(options: Required<Pick<NavigateToEntryOptions, 'forceReload'>> & NavigateToEntryOptions) {
  const {
    entry,
    sourceEntry,
    forceReload,
    navSeqRef,
    tabsRef,
    activeTabPathRef,
    setTabs,
    setActiveTabPath,
    onMissingActiveVault,
    onMissingNotePath,
    onUnreadableNoteContent,
  } = options

  const { seq, cachedEntry } = startEntryNavigation({
    entry,
    navSeqRef,
    activeTabPathRef,
    setActiveTabPath,
  })

  try {
    markNoteOpenTrace(entry.path, 'contentLoadStart')
    const content = await loadContentForOpen({
      entry,
      forceReload,
      cachedEntry,
    })
    markNoteOpenTrace(entry.path, 'contentLoadEnd')
    if (!shouldApplyLoadedEntry({
      seq,
      navSeqRef,
      content,
      forceReload,
      activeTabPathRef,
      tabsRef,
      path: entry.path,
    })) return
    setSingleTab(tabsRef, setTabs, { entry, content })
  } catch (err) {
    handleEntryLoadFailure({
      entry,
      callbackEntry: callbackEntryForLoadFailure(entry, sourceEntry),
      seq,
      navSeqRef,
      tabsRef,
      activeTabPathRef,
      setTabs,
      setActiveTabPath,
      error: err,
      onMissingActiveVault,
      onMissingNotePath,
      onUnreadableNoteContent,
    })
  }
}

async function navigateToEntry(options: NavigateToEntryOptions) {
  const forceReload = options.forceReload ?? false

  if (options.entry.fileKind === 'binary') {
    openBinaryEntry(options)
    return
  }

  if (!forceReload && reopenAlreadyViewingEntry(options)) return

  await loadTextEntry({ ...options, forceReload })
}

interface TabStore extends TabSelectionRefs {
  navSeqRef: React.MutableRefObject<number>
  beforeNavigateSeqRef: React.MutableRefObject<number>
  requestedActiveTabPathRef: React.MutableRefObject<string | null>
}

type BeforeNavigate = (fromPath: string, toPath: string) => Promise<void>
type NavigationBoundary = (targetPath: string, navigate: () => void | Promise<void>) => Promise<boolean>

interface TabOpenContext extends EntryFailureCallbacks {
  store: TabStore
  executeNavigation: NavigationBoundary
  hasUnsavedChanges?: (path: string) => boolean
}

function beforeNavigateSourcePath(
  beforeNavigate: BeforeNavigate | undefined,
  currentPath: string | null,
  targetPath: string,
): string | null {
  if (!beforeNavigate || !currentPath) return null
  return notePathsMatch(currentPath, targetPath) ? null : currentPath
}

async function runBeforeNavigate(beforeNavigate: BeforeNavigate, currentPath: string, targetPath: string) {
  try {
    markNoteOpenTrace(targetPath, 'beforeNavigateStart')
    await beforeNavigate(currentPath, targetPath)
    markNoteOpenTrace(targetPath, 'beforeNavigateEnd')
    return true
  } catch (err) {
    console.warn('Failed to persist note before navigation:', err)
    failNoteOpenTrace(targetPath, 'before-navigate-failed')
    return false
  }
}

async function runNavigationWithBoundary(
  store: TabStore,
  beforeNavigate: BeforeNavigate | undefined,
  targetPath: string,
  navigate: () => void | Promise<void>,
) {
  const seq = ++store.beforeNavigateSeqRef.current
  const currentPath = beforeNavigateSourcePath(beforeNavigate, store.activeTabPathRef.current, targetPath)
  if (beforeNavigate && currentPath) {
    if (!(await runBeforeNavigate(beforeNavigate, currentPath, targetPath))) return false
    if (store.beforeNavigateSeqRef.current !== seq) return false
  }
  await navigate()
  return true
}

function entryNavigationTargets(ctx: TabOpenContext) {
  const { store } = ctx
  return {
    navSeqRef: store.navSeqRef,
    tabsRef: store.tabsRef,
    activeTabPathRef: store.activeTabPathRef,
    setTabs: store.setTabs,
    setActiveTabPath: store.setActiveTabPath,
    onMissingActiveVault: ctx.onMissingActiveVault,
    onMissingNotePath: ctx.onMissingNotePath,
    onUnreadableNoteContent: ctx.onUnreadableNoteContent,
  }
}

async function navigateWithRequestedPath(
  ctx: TabOpenContext,
  path: string,
  navigate: () => void | Promise<void>,
) {
  const navigated = await ctx.executeNavigation(path, navigate)
  if (!navigated) {
    resetRequestedPathIfStillPending(ctx.store.requestedActiveTabPathRef, ctx.store.activeTabPathRef, path)
  }
}

function isAlreadyViewingDirtyEntry(ctx: TabOpenContext, path: string) {
  return notePathsMatch(path, ctx.store.activeTabPathRef.current) && !!ctx.hasUnsavedChanges?.(path)
}

/** Open a note — replaces the current note (single-note model). */
async function selectNote(ctx: TabOpenContext, entry: VaultEntry) {
  const openEntry = normalizeOpenEntry(entry)
  if (!openEntry) return
  closeDeletedNote()
  ctx.store.requestedActiveTabPathRef.current = openEntry.path
  if (!isAlreadyViewingDirtyEntry(ctx, openEntry.path)) {
    beginNoteOpenTrace(openEntry.path, 'select-note')
  }
  await navigateWithRequestedPath(ctx, openEntry.path, () => navigateToEntry({
    ...entryNavigationTargets(ctx),
    entry: openEntry,
    sourceEntry: entry,
    hasUnsavedChanges: ctx.hasUnsavedChanges,
  }))
}

async function replaceActiveTab(ctx: TabOpenContext, entry: VaultEntry) {
  const openEntry = normalizeOpenEntry(entry)
  if (!openEntry) return
  ctx.store.requestedActiveTabPathRef.current = openEntry.path
  const replacingDifferentEntry = !notePathsMatch(openEntry.path, ctx.store.activeTabPathRef.current)
  if (replacingDifferentEntry) {
    closeDeletedNote()
    beginNoteOpenTrace(openEntry.path, 'replace-active-tab')
  }
  await navigateWithRequestedPath(ctx, openEntry.path, () => navigateToEntry({
    ...entryNavigationTargets(ctx),
    entry: openEntry,
    sourceEntry: entry,
    forceReload: !replacingDifferentEntry,
  }))
}

/** Open a tab with known content — no IPC round-trip. Used for newly created notes. */
function openWithContent(ctx: TabOpenContext, entry: VaultEntry, content: string) {
  const openEntry = normalizeOpenEntry(entry)
  if (!openEntry) return
  const { store } = ctx
  closeDeletedNote()
  store.requestedActiveTabPathRef.current = openEntry.path
  void navigateWithRequestedPath(ctx, openEntry.path, () => {
    cacheNoteContent(openEntry.path, content, openEntry)
    setSingleTab(store.tabsRef, store.setTabs, { entry: openEntry, content })
    syncActiveTabPath(store.activeTabPathRef, store.setActiveTabPath, openEntry.path)
  })
}

function switchTab(store: TabStore, path: string) {
  store.requestedActiveTabPathRef.current = path
  syncActiveTabPath(store.activeTabPathRef, store.setActiveTabPath, path)
}

function closeAll(store: TabStore) {
  store.navSeqRef.current += 1
  store.beforeNavigateSeqRef.current += 1
  store.tabsRef.current = []
  store.setTabs([])
  store.requestedActiveTabPathRef.current = null
  syncActiveTabPath(store.activeTabPathRef, store.setActiveTabPath, null)
}

function useTabStore() {
  // Single-note model: tabs has 0 or 1 elements.
  const [tabs, setTabs] = useState<Tab[]>([])
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null)
  const activeTabPathRef = useRef(activeTabPath)
  const requestedActiveTabPathRef = useRef<string | null>(activeTabPath)
  useEffect(() => { activeTabPathRef.current = activeTabPath })
  const tabsRef = useRef(tabs)
  useEffect(() => { tabsRef.current = tabs })

  // Sequence counter for rapid-switch safety: only the latest navigation wins.
  const navSeqRef = useRef(0)
  const beforeNavigateSeqRef = useRef(0)
  const store = useMemo<TabStore>(() => ({
    navSeqRef,
    beforeNavigateSeqRef,
    tabsRef,
    activeTabPathRef,
    requestedActiveTabPathRef,
    setTabs,
    setActiveTabPath,
  }), [])
  return { tabs, activeTabPath, store }
}

function useEntryOpenHandlers(store: TabStore, options: TabManagementOptions) {
  const { beforeNavigate, hasUnsavedChanges, onMissingActiveVault, onMissingNotePath, onUnreadableNoteContent } = options

  const executeNavigation = useCallback<NavigationBoundary>(
    (targetPath, navigate) => runNavigationWithBoundary(store, beforeNavigate, targetPath, navigate),
    [store, beforeNavigate],
  )

  const handleSelectNote = useCallback((entry: VaultEntry) => selectNote({
    store, executeNavigation, hasUnsavedChanges, onMissingActiveVault, onMissingNotePath, onUnreadableNoteContent,
  }, entry), [store, executeNavigation, hasUnsavedChanges, onMissingActiveVault, onMissingNotePath, onUnreadableNoteContent])

  const openTabWithContent = useCallback((entry: VaultEntry, content: string) => {
    openWithContent({ store, executeNavigation }, entry, content)
  }, [store, executeNavigation])

  const handleReplaceActiveTab = useCallback((entry: VaultEntry) => replaceActiveTab({
    store, executeNavigation, onMissingActiveVault, onMissingNotePath, onUnreadableNoteContent,
  }, entry), [store, executeNavigation, onMissingActiveVault, onMissingNotePath, onUnreadableNoteContent])

  return { handleSelectNote, openTabWithContent, handleReplaceActiveTab }
}

export function useTabManagement(options: TabManagementOptions = {}) {
  const { tabs, activeTabPath, store } = useTabStore()
  const { handleSelectNote, openTabWithContent, handleReplaceActiveTab } = useEntryOpenHandlers(store, options)
  const handleSwitchTab = useCallback((path: string) => switchTab(store, path), [store])
  const closeAllTabs = useCallback(() => closeAll(store), [store])

  return {
    tabs,
    setTabs: store.setTabs,
    activeTabPath,
    activeTabPathRef: store.activeTabPathRef,
    requestedActiveTabPathRef: store.requestedActiveTabPathRef,
    handleSelectNote,
    openTabWithContent,
    handleSwitchTab,
    handleReplaceActiveTab,
    closeAllTabs,
  }
}
