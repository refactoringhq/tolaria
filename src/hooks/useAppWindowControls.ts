import type { MutableRefObject } from 'react'
import { useCallback, useRef } from 'react'
import type { NotePdfExportSource } from '../utils/notePdfExport'
import { isWindows } from '../utils/platform'
import { isWebBuild } from '../utils/webBuild'
import type { useLayoutPanels } from './useLayoutPanels'
import {
  applyMainWindowSizeConstraints,
  getMainWindowMinWidth,
  useMainWindowSizeConstraints,
} from './useMainWindowSizeConstraints'
import { usePhoneLayout } from './usePhoneLayout'
import { useSharedNotesReader, useSharedNotesView } from './useSharedNotesView'
import { useTabletSidebar } from './useTabletSidebar'
import { useViewMode, type ViewMode } from './useViewMode'
import { transitionWorkspacePanes } from './transitionWorkspacePanes'
import { useZoom } from './useZoom'

type FindInNoteHandler = (options?: { replace?: boolean }) => void
type PdfExportHandler = (source?: NotePdfExportSource) => void
type WindowConstraintUpdater = (
  nextSidebarVisible: boolean,
  nextNoteListVisible: boolean,
  nextInspectorCollapsed?: boolean,
) => void

interface UseAppWindowControlsParams {
  layout: ReturnType<typeof useLayoutPanels>
  windowMode: boolean
}

interface AppWindowActionRefs {
  diffToggleRef: MutableRefObject<() => void>
  findInNoteRef: MutableRefObject<FindInNoteHandler | null>
  pdfExportRef: MutableRefObject<PdfExportHandler | null>
  rawToggleRef: MutableRefObject<() => void>
  tableOfContentsToggleRef: MutableRefObject<() => void>
}

interface AppWindowControls {
  diffToggleRef: MutableRefObject<() => void>
  findInNoteRef: MutableRefObject<FindInNoteHandler | null>
  handleCollapseSidebar: () => void
  handleSetViewMode: (mode: ViewMode) => void
  handleToggleInspector: () => void
  noteListVisible: boolean
  pdfExportRef: MutableRefObject<PdfExportHandler | null>
  rawToggleRef: MutableRefObject<() => void>
  sidebarVisible: boolean
  tableOfContentsToggleRef: MutableRefObject<() => void>
  uncoverNoteList: () => void
  zoom: ReturnType<typeof useZoom>
}

function useAppWindowActionRefs(): AppWindowActionRefs {
  return {
    diffToggleRef: useRef<() => void>(() => { /* Initialized before the action is exposed. */ }),
    findInNoteRef: useRef<FindInNoteHandler | null>(null),
    pdfExportRef: useRef<PdfExportHandler | null>(null),
    rawToggleRef: useRef<() => void>(() => { /* Initialized before the action is exposed. */ }),
    tableOfContentsToggleRef: useRef<() => void>(() => { /* Initialized before the action is exposed. */ }),
  }
}

function useMainWindowConstraintUpdater(
  layout: ReturnType<typeof useLayoutPanels>,
  windowMode: boolean,
): WindowConstraintUpdater {
  return useCallback((
    nextSidebarVisible: boolean,
    nextNoteListVisible: boolean,
    nextInspectorCollapsed: boolean = layout.inspectorCollapsed,
  ) => {
    if (windowMode) return

    const minWidth = getMainWindowMinWidth({
      sidebarVisible: nextSidebarVisible,
      noteListVisible: nextNoteListVisible,
      inspectorCollapsed: nextInspectorCollapsed,
    })

    void applyMainWindowSizeConstraints(minWidth, { growToFit: !isWindows() })
      .catch((err: unknown) => { console.warn('[window] Size constraints failed:', err); })
  }, [layout.inspectorCollapsed, windowMode])
}

function useWindowViewMode(windowMode: boolean, updateMainWindowConstraints: WindowConstraintUpdater) {
  const vaultViewMode = useViewMode(windowMode ? 'editor-only' : undefined)
  const viewMode = useSharedNotesView() ?? vaultViewMode
  const { setViewMode, noteListVisible, sidebarVisible: fullLayout } = viewMode
  // Tablets show the note list and the note, with the sidebar collapsed (TOL-194).
  const { collapse: collapseTabletSidebar, followViewMode, sidebarVisible, uncoverNoteList } = useTabletSidebar({
    enabled: !windowMode && isWebBuild(),
    sidebarVisible: viewMode.sidebarVisible,
  })

  const handleSetViewMode = useCallback((mode: ViewMode) => {
    // A tablet only puts its sidebar away: the desktop shares the vault's view mode.
    if (mode === 'editor-list' && fullLayout && collapseTabletSidebar()) return
    transitionWorkspacePanes('left', () => {
      setViewMode(mode)
      followViewMode(mode)
      updateMainWindowConstraints(mode === 'all', mode !== 'editor-only')
    })
  }, [collapseTabletSidebar, followViewMode, fullLayout, setViewMode, updateMainWindowConstraints])

  const handleCollapseSidebar = useCallback(() => {
    handleSetViewMode('editor-list')
  }, [handleSetViewMode])

  return { handleCollapseSidebar, handleSetViewMode, noteListVisible, sidebarVisible, uncoverNoteList }
}

function useInspectorToggler(setInspectorCollapsed: ReturnType<typeof useLayoutPanels>['setInspectorCollapsed']) {
  return useCallback(() => {
    transitionWorkspacePanes('properties', () => {
      setInspectorCollapsed((collapsed) => !collapsed)
    })
  }, [setInspectorCollapsed])
}

function useWindowSizeConstraints(
  windowMode: boolean,
  layout: ReturnType<typeof useLayoutPanels>,
  sidebarVisible: boolean,
  noteListVisible: boolean,
): void {
  useMainWindowSizeConstraints({
    enabled: !windowMode,
    sidebarVisible,
    noteListVisible,
    inspectorCollapsed: layout.inspectorCollapsed,
  })
}

export function useAppWindowControls({
  layout,
  windowMode,
}: UseAppWindowControlsParams): AppWindowControls {
  const {
    diffToggleRef,
    findInNoteRef,
    pdfExportRef,
    rawToggleRef,
    tableOfContentsToggleRef,
  } = useAppWindowActionRefs()

  const zoom = useZoom()
  const updateMainWindowConstraints = useMainWindowConstraintUpdater(layout, windowMode)
  const {
    handleCollapseSidebar,
    handleSetViewMode,
    noteListVisible,
    sidebarVisible,
    uncoverNoteList,
  } = useWindowViewMode(windowMode, updateMainWindowConstraints)
  // Single shared notes come without a vault to navigate (TOL-637).
  const wholeVault = useSharedNotesReader() === null
  const phoneNavigationEnabled = usePhoneLayout(!windowMode && isWebBuild() && wholeVault)

  const handleToggleInspector = useInspectorToggler(layout.setInspectorCollapsed)

  useWindowSizeConstraints(windowMode, layout, sidebarVisible, noteListVisible)

  return {
    diffToggleRef,
    findInNoteRef,
    handleCollapseSidebar,
    handleSetViewMode,
    handleToggleInspector,
    noteListVisible,
    pdfExportRef,
    rawToggleRef,
    sidebarVisible: sidebarVisible || phoneNavigationEnabled,
    tableOfContentsToggleRef,
    uncoverNoteList,
    zoom,
  }
}
