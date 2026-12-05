import type { DragEndEvent, useSensors } from '@dnd-kit/core'
import { memo } from 'react'
import type { AppLocale } from '../lib/i18n'
import { viewIdentityKey } from '../utils/viewIdentity'
import { FolderTree } from './FolderTree'
import { PhoneNavigationBar } from './phone/PhoneNavigationBar'
import { usePhoneSidebarSelection } from './phone/usePhoneSidebarSelection'
import { SidebarPinnedViewSlot } from './SidebarPinnedViewSlot'
import { SidebarInteractionOverlays } from './sidebar/SidebarInteractionOverlays'
import {
  SidebarCreatableLoadingSection,
  SidebarFavoritesLoadingSection,
  SidebarTypesLoadingSection,
} from './sidebar/SidebarLoadingSections'
import {
  FavoritesSection,
  type SidebarSectionProps,
  SidebarTitleBar,
  SidebarTopNav,
  TypesSection,
  ViewsSection,
} from './sidebar/SidebarSections'
import type { useSidebarCollapsed, useSidebarSections } from './sidebar/sidebarHooks'
import type { SidebarProps } from './sidebar/sidebarTypes'
import { useSidebarRuntime } from './sidebar/useSidebarRuntime'
import type { useSidebarTypeInteractions } from './sidebar/useSidebarTypeInteractions'

interface SidebarNavigationProps
  extends Pick<
  SidebarProps,
  | 'entries'
  | 'selection'
  | 'onSelect'
  | 'onSelectFavorite'
  | 'onReorderFavorites'
  | 'views'
  | 'pinnedView'
  | 'isPinnedView'
  | 'onUnpinView'
  | 'onCreateView'
  | 'onEditView'
  | 'onDeleteView'
  | 'onUpdateViewDefinition'
  | 'onReorderViews'
  | 'onPinView'
  | 'folders'
  | 'onCreateFolder'
  | 'onRenameFolder'
  | 'onDeleteFolder'
  | 'folderFileActions'
  | 'renamingFolderPath'
  | 'onStartRenameFolder'
  | 'onCancelRenameFolder'
  | 'onCanDropNoteOnFolder'
  | 'onMoveNoteToFolder'
  | 'vaultRootPath'
  | 'workspaceOrder'
  | 'showInbox'
  | 'inboxCount'
  | 'onCreateNewType'
  | 'locale'
  | 'loading'
> {
  activeCount: number
  archivedCount: number
  groupCollapsed: ReturnType<typeof useSidebarCollapsed>['collapsed']
  toggleGroup: ReturnType<typeof useSidebarCollapsed>['toggle']
  visibleSections: ReturnType<typeof useSidebarSections>['visibleSections']
  allSectionGroups: ReturnType<typeof useSidebarSections>['allSectionGroups']
  sectionIds: string[]
  sensors: ReturnType<typeof useSensors>
  handleDragEnd: (event: DragEndEvent) => void
  sectionProps: SidebarSectionProps
  typeInteractions: ReturnType<typeof useSidebarTypeInteractions>
  isSectionVisible: (type: string) => boolean
  toggleVisibility: (type: string, typeEntryPath?: string) => void
}

type SidebarFavoritesNavigationProps = Pick<
  SidebarNavigationProps,
  | 'loading'
  | 'entries'
  | 'selection'
  | 'onSelect'
  | 'onSelectFavorite'
  | 'onReorderFavorites'
  | 'groupCollapsed'
  | 'toggleGroup'
  | 'locale'
>

type SidebarViewsNavigationProps = Pick<
  SidebarNavigationProps,
  | 'loading'
  | 'views'
  | 'selection'
  | 'onSelect'
  | 'onCreateView'
  | 'onEditView'
  | 'onDeleteView'
  | 'onUpdateViewDefinition'
  | 'onReorderViews'
  | 'onPinView'
  | 'groupCollapsed'
  | 'toggleGroup'
  | 'sensors'
  | 'entries'
  | 'locale'
>

type SidebarTypesNavigationProps = Pick<
  SidebarNavigationProps,
  | 'loading'
  | 'entries'
  | 'visibleSections'
  | 'allSectionGroups'
  | 'sectionIds'
  | 'sensors'
  | 'handleDragEnd'
  | 'sectionProps'
  | 'groupCollapsed'
  | 'toggleGroup'
  | 'typeInteractions'
  | 'isSectionVisible'
  | 'toggleVisibility'
  | 'onCreateNewType'
  | 'workspaceOrder'
  | 'locale'
>

type SidebarFoldersNavigationProps = Pick<
  SidebarNavigationProps,
  | 'loading'
  | 'folders'
  | 'selection'
  | 'onSelect'
  | 'onCreateFolder'
  | 'onRenameFolder'
  | 'onDeleteFolder'
  | 'folderFileActions'
  | 'renamingFolderPath'
  | 'onStartRenameFolder'
  | 'onCancelRenameFolder'
  | 'onCanDropNoteOnFolder'
  | 'onMoveNoteToFolder'
  | 'vaultRootPath'
  | 'groupCollapsed'
  | 'toggleGroup'
  | 'locale'
>

function SidebarFavoritesNavigation(options: SidebarFavoritesNavigationProps) {
  const {
    loading,
    entries,
    selection,
    onSelect,
    onSelectFavorite,
    onReorderFavorites,
    groupCollapsed,
    toggleGroup,
    locale,
  } = options
  if (loading) {
    return (
      <SidebarFavoritesLoadingSection
        collapsed={groupCollapsed.favorites}
        locale={locale}
        onToggle={() => toggleGroup('favorites')}
      />
    )
  }

  return (
    <div className="border-b border-border">
      <FavoritesSection
        entries={entries}
        selection={selection}
        onSelect={onSelect}
        onSelectNote={onSelectFavorite}
        onReorder={onReorderFavorites}
        collapsed={groupCollapsed.favorites}
        locale={locale}
        onToggle={() => toggleGroup('favorites')}
      />
    </div>
  )
}

function SidebarViewsNavigation(options: SidebarViewsNavigationProps) {
  const {
    loading,
    views,
    selection,
    onSelect,
    onCreateView,
    onEditView,
    onDeleteView,
    onUpdateViewDefinition,
    onReorderViews,
    onPinView,
    groupCollapsed,
    toggleGroup,
    sensors,
    entries,
    locale,
  } = options
  if (loading) {
    return (
      <SidebarCreatableLoadingSection
        collapsed={groupCollapsed.views}
        kind="views"
        locale={locale}
        onCreate={onCreateView}
        onToggle={() => toggleGroup('views')}
      />
    )
  }

  return (
    <ViewsSection
      views={views ?? []}
      selection={selection}
      onSelect={onSelect}
      collapsed={groupCollapsed.views}
      onToggle={() => toggleGroup('views')}
      onCreateView={onCreateView}
      onEditView={onEditView}
      onDeleteView={onDeleteView}
      onUpdateViewDefinition={onUpdateViewDefinition}
      onReorderViews={onReorderViews}
      onPinView={onPinView}
      sensors={sensors}
      entries={entries}
      locale={locale}
    />
  )
}

function SidebarTypesNavigation(options: SidebarTypesNavigationProps) {
  const {
    loading,
    visibleSections,
    allSectionGroups,
    sectionIds,
    sensors,
    handleDragEnd,
    sectionProps,
    groupCollapsed,
    toggleGroup,
    typeInteractions,
    isSectionVisible,
    toggleVisibility,
    onCreateNewType,
    workspaceOrder,
    locale,
  } = options
  if (loading) {
    return (
      <SidebarTypesLoadingSection
        collapsed={groupCollapsed.sections}
        locale={locale}
        onCreateNewType={onCreateNewType}
        onToggle={() => toggleGroup('sections')}
      />
    )
  }

  return (
    <TypesSection
      entries={sectionProps.entries}
      visibleSections={visibleSections}
      allSectionGroups={allSectionGroups}
      sectionIds={sectionIds}
      sensors={sensors}
      handleDragEnd={handleDragEnd}
      sectionProps={sectionProps}
      collapsed={groupCollapsed.sections}
      onToggle={() => toggleGroup('sections')}
      showCustomize={typeInteractions.showCustomize}
      setShowCustomize={typeInteractions.setShowCustomize}
      isSectionVisible={isSectionVisible}
      toggleVisibility={toggleVisibility}
      onCreateNewType={onCreateNewType}
      customizeRef={typeInteractions.customizeRef}
      workspaceOrder={workspaceOrder}
      locale={locale}
    />
  )
}

function SidebarFoldersNavigation(options: SidebarFoldersNavigationProps) {
  const {
    loading,
    folders = [],
    selection,
    onSelect,
    onCreateFolder,
    onRenameFolder,
    onDeleteFolder,
    folderFileActions,
    renamingFolderPath,
    onStartRenameFolder,
    onCancelRenameFolder,
    onCanDropNoteOnFolder,
    onMoveNoteToFolder,
    vaultRootPath,
    groupCollapsed,
    toggleGroup,
    locale,
  } = options
  if (loading) {
    return <SidebarFoldersLoading collapsed={groupCollapsed.folders} locale={locale} onToggle={() => toggleGroup('folders')} />
  }

  return (
    <FolderTree
      folders={folders}
      selection={selection}
      onSelect={onSelect}
      onCreateFolder={onCreateFolder}
      onRenameFolder={onRenameFolder}
      onDeleteFolder={onDeleteFolder}
      folderFileActions={folderFileActions}
      renamingFolderPath={renamingFolderPath}
      onStartRenameFolder={onStartRenameFolder}
      onCancelRenameFolder={onCancelRenameFolder}
      onCanDropNote={onCanDropNoteOnFolder}
      onMoveNoteToFolder={onMoveNoteToFolder}
      collapsed={groupCollapsed.folders}
      locale={locale}
      onToggle={() => toggleGroup('folders')}
      vaultRootPath={vaultRootPath}
    />
  )
}

function SidebarFoldersLoading({ collapsed, locale, onToggle }: { collapsed: boolean; locale?: AppLocale; onToggle: () => void }) {
  return <SidebarCreatableLoadingSection collapsed={collapsed} kind="folders" locale={locale} onToggle={onToggle} />
}

function SidebarTopNavigation(props: SidebarNavigationProps) {
  const { showInbox = true, inboxCount = 0, locale = "en", loading = false } = props
  return (
    <>
      <SidebarTopNav
        selection={props.selection}
        onSelect={props.onSelect}
        showInbox={showInbox}
        inboxCount={inboxCount}
        activeCount={props.activeCount}
        archivedCount={props.archivedCount}
        locale={locale}
        loading={loading}
        hideEmpty={props.isPinnedView}
        hideAllNotes={!!props.pinnedView}
      />
      {(props.loading || props.entries.some((entry) => entry.favorite && !entry.archived)) && (
        <SidebarFavoritesNavigation
          loading={props.loading}
          entries={props.entries}
          selection={props.selection}
          onSelect={props.onSelect}
          onSelectFavorite={props.onSelectFavorite}
          onReorderFavorites={props.onReorderFavorites}
          groupCollapsed={props.groupCollapsed}
          toggleGroup={props.toggleGroup}
          locale={props.locale}
        />
      )}
    </>
  )
}

function SidebarViewAndTypeNavigation(props: SidebarNavigationProps) {
  const views = props.views ?? []
  const hasViews = props.loading || views.length > 0 || !!props.onCreateView

  return (
    <>
      {hasViews && (
        <SidebarViewsNavigation
          loading={props.loading}
          views={views.filter((view) => viewIdentityKey(view) !== (props.pinnedView ? viewIdentityKey(props.pinnedView) : null))}
          selection={props.selection}
          onSelect={props.onSelect}
          onCreateView={props.onCreateView}
          onEditView={props.onEditView}
          onDeleteView={props.onDeleteView}
          onUpdateViewDefinition={props.onUpdateViewDefinition}
          onReorderViews={props.onReorderViews}
          onPinView={props.onPinView}
          groupCollapsed={props.groupCollapsed}
          toggleGroup={props.toggleGroup}
          sensors={props.sensors}
          entries={props.entries}
          locale={props.locale}
        />
      )}
      <SidebarTypesNavigation
        loading={props.loading}
        entries={props.entries}
        visibleSections={props.visibleSections}
        allSectionGroups={props.allSectionGroups}
        sectionIds={props.sectionIds}
        sensors={props.sensors}
        handleDragEnd={props.handleDragEnd}
        sectionProps={props.sectionProps}
        groupCollapsed={props.groupCollapsed}
        toggleGroup={props.toggleGroup}
        typeInteractions={props.typeInteractions}
        isSectionVisible={props.isSectionVisible}
        toggleVisibility={props.toggleVisibility}
        onCreateNewType={props.onCreateNewType}
        workspaceOrder={props.workspaceOrder}
        locale={props.locale}
      />
    </>
  )
}

function SidebarNavigation(props: SidebarNavigationProps) {
  return (
    <nav
      className="flex-1 overflow-y-auto"
      onScroll={({ currentTarget }) => currentTarget.toggleAttribute('data-scrolled', currentTarget.scrollTop > 0)}
    >
      <SidebarTopNavigation {...props} />
      <SidebarViewAndTypeNavigation {...props} />
      <SidebarFoldersNavigation
        loading={props.loading}
        folders={props.folders ?? []}
        selection={props.selection}
        onSelect={props.onSelect}
        onCreateFolder={props.onCreateFolder}
        onRenameFolder={props.onRenameFolder}
        onDeleteFolder={props.onDeleteFolder}
        folderFileActions={props.folderFileActions}
        renamingFolderPath={props.renamingFolderPath}
        onStartRenameFolder={props.onStartRenameFolder}
        onCancelRenameFolder={props.onCancelRenameFolder}
        onCanDropNoteOnFolder={props.onCanDropNoteOnFolder}
        onMoveNoteToFolder={props.onMoveNoteToFolder}
        vaultRootPath={props.vaultRootPath}
        groupCollapsed={props.groupCollapsed}
        toggleGroup={props.toggleGroup}
        locale={props.locale}
      />
    </nav>
  )
}

interface SidebarRuntimeNavigationProps {
  props: SidebarProps
  runtime: ReturnType<typeof useSidebarRuntime>
}

function SidebarRuntimeNavigation({ props, runtime }: SidebarRuntimeNavigationProps) {
  return (
    <SidebarNavigation
      entries={props.entries}
      selection={props.selection}
      onSelect={props.onSelect}
      onSelectFavorite={props.onSelectFavorite}
      onReorderFavorites={props.onReorderFavorites}
      views={props.views}
      pinnedView={props.pinnedView}
      isPinnedView={props.isPinnedView}
      onUnpinView={props.onUnpinView}
      onPinView={props.onPinView}
      onCreateView={props.onCreateView}
      onEditView={props.onEditView}
      onDeleteView={props.onDeleteView}
      onUpdateViewDefinition={props.onUpdateViewDefinition}
      onReorderViews={props.onReorderViews}
      folders={props.folders}
      onCreateFolder={props.onCreateFolder}
      onRenameFolder={props.onRenameFolder}
      onDeleteFolder={props.onDeleteFolder}
      folderFileActions={props.folderFileActions}
      renamingFolderPath={props.renamingFolderPath}
      onStartRenameFolder={props.onStartRenameFolder}
      onCancelRenameFolder={props.onCancelRenameFolder}
      onCanDropNoteOnFolder={props.onCanDropNoteOnFolder}
      onMoveNoteToFolder={props.onMoveNoteToFolder}
      vaultRootPath={props.vaultRootPath}
      workspaceOrder={props.workspaceOrder}
      showInbox={props.showInbox}
      inboxCount={props.inboxCount}
      locale={props.locale}
      loading={props.loading}
      onCreateNewType={props.onCreateNewType}
      activeCount={runtime.activeCount}
      archivedCount={runtime.archivedCount}
      groupCollapsed={runtime.groupCollapsed}
      toggleGroup={runtime.toggleGroup}
      visibleSections={runtime.visibleSections}
      allSectionGroups={runtime.allSectionGroups}
      sectionIds={runtime.sectionIds}
      sensors={runtime.sensors}
      handleDragEnd={runtime.handleDragEnd}
      sectionProps={runtime.sectionProps}
      typeInteractions={runtime.typeInteractions}
      isSectionVisible={runtime.isSectionVisible}
      toggleVisibility={runtime.toggleVisibility}
    />
  )
}

export const Sidebar = memo(function Sidebar(props: SidebarProps) {
  const locale = props.locale ?? 'en'
  const phoneSelection = usePhoneSidebarSelection(props)
  const navigationProps = { ...props, ...phoneSelection }
  const runtime = useSidebarRuntime(navigationProps)

  return (
    <aside className="relative flex h-full flex-col overflow-hidden border-r border-[var(--sidebar-border)] bg-sidebar text-sidebar-foreground">
      <PhoneNavigationBar locale={locale} placement="navigation" />
      <div className="sidebar-heading shrink-0">
        <SidebarTitleBar
          locale={locale}
          onCollapse={props.onCollapse}
          onGoBack={props.onGoBack}
          onGoForward={props.onGoForward}
          canGoBack={props.canGoBack}
          canGoForward={props.canGoForward}
        />
        {props.workspaceHeader}
      </div>
      {props.pinnedView && <SidebarPinnedViewSlot view={props.pinnedView} locale={locale} selection={props.selection} onSelect={props.onSelect} onUnpin={props.onUnpinView} />}
      <SidebarRuntimeNavigation props={navigationProps} runtime={runtime} />
      {props.utilities}
      <SidebarInteractionOverlays locale={locale} runtime={runtime} />
    </aside>
  )
})
