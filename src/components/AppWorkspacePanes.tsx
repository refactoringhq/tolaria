import type { ComponentProps, ReactNode } from 'react'
import { useSharedNotesReader } from '../hooks/useSharedNotesView'
import type { UpdateStatus } from '../hooks/useUpdater'
import { AiWorkspaceFloatingButton } from './AiWorkspaceFloatingButton'
import { LazyEditor } from './LazyEditor'
import { NoteList } from './NoteList'
import { PulseView } from './PulseView'
import { ResizeHandle } from './ResizeHandle'
import { Sidebar } from './Sidebar'
import { useAllowedChanges } from './allowedChanges'
import { createWorkspaceList, editableNoteActions, type OpenNoteActionOptions, type WorkspaceListOptions } from './appWorkspacePaneProps'

interface PaneLayout {
  sidebarWidth: number
  noteListWidth: number
  handleSidebarResize: ComponentProps<typeof ResizeHandle>['onResize']
  handleNoteListResize: ComponentProps<typeof ResizeHandle>['onResize']
}

type SidebarProps = ComponentProps<typeof Sidebar>
type AiButtonProps = ComponentProps<typeof AiWorkspaceFloatingButton>

interface WorkspaceAiOptions extends Omit<AiButtonProps, 'defaultTarget' | 'providers' | 'updateBannerVisible'> {
  enabled: boolean
  updateState: UpdateStatus['state']
  defaultTarget?: AiButtonProps['defaultTarget'] | null
  providers?: AiButtonProps['providers'] | null
}

interface BrowserWindow {
  /** The floating controls of the window's bottom corner while no sidebar holds them. */
  corner: ReactNode
  /** In place of the note list for people who have single notes of a vault (TOL-637). */
  sharedList: ReactNode
  /** In place of the note list while "Recently deleted" is open (TOL-642). */
  deletedList: ReactNode
  /** The note chosen there, in the editor's place. */
  deletedNote: ReactNode
}

interface AppWorkspacePanesProps {
  primaryWindow: boolean
  /** Only in a browser window. */
  browserWindow?: BrowserWindow
  collectionLayout: 'list' | 'kanban'
  noteOpen: boolean
  layout: PaneLayout
  highlightedPane: string | null | undefined
  onCollapseSidebar: () => void
  sidebar: Omit<SidebarProps, 'pluralizeTypeLabels'>
  pluralizeTypeLabels?: SidebarProps['pluralizeTypeLabels'] | null
  canReorderSavedViews: boolean
  list: WorkspaceListOptions
  editor: Omit<ComponentProps<typeof LazyEditor>, 'leftPanelsCollapsed' | 'onToggleAIChat'>
  noteActions: OpenNoteActionOptions
  ai: WorkspaceAiOptions
}

function WorkspaceSidebar({
  canReorderSavedViews, layout, list, onCollapseSidebar, pluralizeTypeLabels, sidebar,
}: Pick<AppWorkspacePanesProps,
  'canReorderSavedViews' | 'layout' | 'list' | 'onCollapseSidebar' | 'pluralizeTypeLabels' | 'sidebar'
>) {
  if (!list.sidebarVisible) return null
  return (
    <>
      <div
        className="app__sidebar"
        style={{ width: layout.sidebarWidth }}
      >
        <Sidebar
          {...sidebar}
          onReorderViews={canReorderSavedViews ? sidebar.onReorderViews : undefined}
          pluralizeTypeLabels={pluralizeTypeLabels ?? true}
        />
      </div>
      <ResizeHandle onResize={layout.handleSidebarResize} collapse={{ label: 'sidebar.action.collapse', action: onCollapseSidebar }} />
    </>
  )
}

function VaultNoteList({ browserWindow, list }: Pick<AppWorkspacePanesProps, 'browserWindow' | 'list'>) {
  const content = createWorkspaceList(list)
  if (!content) return null
  if (content.kind === 'deleted') return browserWindow?.deletedList
  return content.kind === 'pulse' ? <PulseView {...content.props} /> : <NoteList {...content.props} />
}

function WorkspaceNoteList({ browserWindow, highlightedPane, layout, list }: Pick<
  AppWorkspacePanesProps, 'browserWindow' | 'highlightedPane' | 'layout' | 'list'
>) {
  const guest = useSharedNotesReader() === 'guest'
  if (!list.visible) return null
  return (
    <>
      <div
        className={highlightedPane === 'notelist' ? 'app__note-list ai-highlight' : 'app__note-list'}
        style={{ width: layout.noteListWidth }}
      >
        {guest ? browserWindow?.sharedList : <VaultNoteList browserWindow={browserWindow} list={list} />}
      </div>
      <ResizeHandle onResize={layout.handleNoteListResize} />
    </>
  )
}

function WorkspaceEditor({ ai, browserWindow, editor, highlightedPane, list, noteActions }: Pick<
  AppWorkspacePanesProps, 'ai' | 'browserWindow' | 'editor' | 'highlightedPane' | 'list' | 'noteActions'
>) {
  const highlightEditor = highlightedPane === 'editor' || highlightedPane === 'tab'
  return (
    <div className={highlightEditor ? 'app__editor ai-highlight' : 'app__editor'}>
      <LazyEditor
        {...editor}
        {...editableNoteActions(noteActions)}
        onToggleAIChat={ai.enabled ? ai.onOpen : undefined}
        leftPanelsCollapsed={!list.sidebarVisible && !list.visible}
      />
      {browserWindow?.deletedNote}
    </div>
  )
}

function WorkspaceAiLauncher({ visible, options }: { visible: boolean; options: WorkspaceAiOptions }) {
  const { defaultTarget, enabled, updateState, providers, ...button } = options
  if (!visible || !enabled) return null
  return (
    <AiWorkspaceFloatingButton
      {...button}
      defaultTarget={defaultTarget ?? undefined}
      providers={providers ?? []}
      updateBannerVisible={updateState !== 'idle' && updateState !== 'error'}
    />
  )
}

export function AppWorkspacePanes(options: AppWorkspacePanesProps) {
  const props = useAllowedChanges(options)
  const { ai, browserWindow, collectionLayout, editor, highlightedPane, layout, list, noteOpen, primaryWindow } = props
  return (
    <div
      className="app"
      data-desktop-sidebar-chrome={primaryWindow ? '' : undefined}
      data-browser-window={browserWindow ? '' : undefined}
      data-collection-layout={collectionLayout}
      data-collection-note-open={noteOpen ? 'true' : 'false'}
    >
      <WorkspaceSidebar {...props} />
      <WorkspaceNoteList browserWindow={browserWindow} highlightedPane={highlightedPane} layout={layout} list={list} />
      <WorkspaceEditor {...props} />
      <WorkspaceAiLauncher visible={!editor.showAIChat} options={ai} />
      {!list.sidebarVisible && browserWindow?.corner}
    </div>
  )
}
