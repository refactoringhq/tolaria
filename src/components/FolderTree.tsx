import { memo, type MouseEvent as ReactMouseEvent, useCallback } from 'react'
import { Plus } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import type { FolderCreationParent, FolderNode, SidebarSelection } from '../types'
import { FolderContextMenu } from './folder-tree/FolderContextMenu'
import { FolderNameInput } from './folder-tree/FolderNameInput'
import { FolderTreeRow } from './folder-tree/FolderTreeRow'
import { folderNodeKey } from './folder-tree/folderTreeUtils'
import { useDisplayedFolders } from './folder-tree/useDisplayedFolders'
import { useFolderContextMenu } from './folder-tree/useFolderContextMenu'
import { useFolderCreation } from './folder-tree/useFolderCreation'
import { useFolderTreeDisclosure } from './folder-tree/useFolderTreeDisclosure'
import { SidebarGroupHeader } from './sidebar/SidebarGroupHeader'
import { translate, type AppLocale } from '../lib/i18n'
import type { FolderFileActions } from '../hooks/useFileActions'

interface FolderTreeProps {
  folders: FolderNode[]
  selection: SidebarSelection
  onSelect: (selection: SidebarSelection) => void
  onCreateFolder?: (name: string, parent?: FolderCreationParent) => Promise<boolean> | boolean
  onRenameFolder?: (folderPath: string, nextName: string, rootPath?: string) => Promise<boolean> | boolean
  onDeleteFolder?: (folderPath: string, rootPath?: string) => void
  folderFileActions?: FolderFileActions
  renamingFolderPath?: string | null
  onStartRenameFolder?: (folderPath: string, rootPath?: string) => void
  onCancelRenameFolder?: () => void
  onCanDropNote?: (notePath: string, folderPath: string) => boolean
  onMoveNoteToFolder?: (notePath: string, folderPath: string) => Promise<unknown> | unknown
  collapsed?: boolean
  locale?: AppLocale
  onToggle?: () => void
  vaultRootPath?: string
}

interface FolderTreeBodyProps
  extends Pick<
  FolderTreeProps,
  | 'locale'
  | 'onCancelRenameFolder'
  | 'onDeleteFolder'
  | 'onRenameFolder'
  | 'onSelect'
  | 'onStartRenameFolder'
  | 'onCanDropNote'
  | 'onMoveNoteToFolder'
  | 'renamingFolderPath'
  | 'selection'
> {
  displayedExpanded: Record<string, boolean>
  displayedFolders: FolderNode[]
  isCreating: boolean
  onCancelCreateFolder: () => void
  onCreateFolderSubmit: (value: string) => Promise<boolean>
  creationParent?: FolderCreationParent
  rootPath?: string
  sectionCollapsed: boolean
  toggleFolder: (path: string) => void
  onOpenMenu: (node: FolderNode, event: ReactMouseEvent<HTMLElement>) => void
}

export const FolderTree = memo(function FolderTree(props: FolderTreeProps) {
  const { folders, selection, onCreateFolder, locale = 'en', vaultRootPath } = props
  const disclosure = useFolderTreeDisclosure(props)
  const { expanded, isCreating, sectionCollapsed } = disclosure
  const creation = useFolderCreation({ ...disclosure, onCreateFolder, selection })
  const canRenameDeleteFolder = useCallback(
    (folderPath: string, rootPath?: string) => folderPath.length > 0 && (!rootPath || rootPath === vaultRootPath),
    [vaultRootPath],
  )
  const menu = useFolderContextMenu({
    ...props,
    onCreateFolder: onCreateFolder ? creation.createInFolder : undefined,
    canRenameDeleteFolder,
  })
  const createFromHeader = () => {
    menu.closeContextMenu()
    creation.createInSelection()
  }
  const { displayedExpanded, displayedFolders } = useDisplayedFolders({ folders, expanded, vaultRootPath, locale })

  if (displayedFolders.length === 0 && !isCreating) return null

  return (
    <div className="border-b border-border" style={{ padding: '0 6px' }}>
      <SidebarGroupHeader
        label={translate(locale, 'sidebar.group.folders')}
        collapsed={sectionCollapsed}
        onToggle={disclosure.handleToggleSection}
      >
        {onCreateFolder && <CreateFolderButton locale={locale} onCreate={createFromHeader} />}
      </SidebarGroupHeader>
      <FolderTreeBody
        {...props}
        displayedExpanded={displayedExpanded}
        displayedFolders={displayedFolders}
        isCreating={isCreating}
        creationParent={creation.creationParent}
        onCancelCreateFolder={creation.cancelCreation}
        onCreateFolderSubmit={creation.submitCreation}
        onOpenMenu={menu.handleOpenMenu}
        rootPath={vaultRootPath}
        sectionCollapsed={sectionCollapsed}
        toggleFolder={disclosure.toggleFolder}
      />
      <FolderMenu menu={menu} locale={locale} />
    </div>
  )
})

function FolderMenu({ menu, locale }: { menu: ReturnType<typeof useFolderContextMenu>; locale: AppLocale }) {
  return (
    <FolderContextMenu
      menu={menu.contextMenu}
      menuRef={menu.menuRef}
      onDelete={menu.handleDeleteFromMenu}
      onReveal={menu.handleRevealFromMenu}
      onCopyPath={menu.handleCopyPathFromMenu}
      onCreateFolder={menu.handleCreateFolderFromMenu}
      onCreateNote={menu.handleCreateNoteFromMenu}
      onRename={menu.handleRenameFromMenu}
      locale={locale}
    />
  )
}

function FolderTreeBody(options: FolderTreeBodyProps) {
  const { displayedExpanded, displayedFolders, isCreating, locale = 'en', creationParent, onCancelCreateFolder, onCancelRenameFolder, onCreateFolderSubmit, onDeleteFolder, onOpenMenu, onRenameFolder, onSelect, onStartRenameFolder, onCanDropNote, onMoveNoteToFolder, renamingFolderPath, rootPath, sectionCollapsed, selection, toggleFolder } = options
  if (sectionCollapsed) return null

  return (
    <div className="flex flex-col gap-0.5 pb-2">
      {displayedFolders.map((node) => (
        <FolderTreeRow
          key={folderNodeKey(node)}
          depth={0}
          expanded={displayedExpanded}
          node={node}
          creationParent={creationParent}
          isCreating={isCreating}
          onCancelCreateFolder={onCancelCreateFolder}
          onCreateFolderSubmit={onCreateFolderSubmit}
          onDeleteFolder={onDeleteFolder}
          onOpenMenu={onOpenMenu}
          onRenameFolder={onRenameFolder}
          onSelect={onSelect}
          onStartRenameFolder={onStartRenameFolder}
          onCanDropNote={onCanDropNote}
          onMoveNoteToFolder={onMoveNoteToFolder}
          onToggle={toggleFolder}
          onCancelRenameFolder={onCancelRenameFolder}
          locale={locale}
          renamingFolderPath={renamingFolderPath}
          rootPath={rootPath}
          selection={selection}
        />
      ))}
      {isCreating && !creationParent && (
        <div style={{ paddingLeft: 8 }}>
          <FolderNameInput
            ariaLabel={translate(locale, 'sidebar.folder.newName')}
            initialValue=""
            placeholder={translate(locale, 'sidebar.folder.name')}
            submitOnBlur={true}
            testId="new-folder-input"
            onCancel={onCancelCreateFolder}
            onSubmit={onCreateFolderSubmit}
          />
        </div>
      )}
    </div>
  )
}

function CreateFolderButton({ locale, onCreate }: { locale: AppLocale; onCreate: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className="h-auto w-auto min-w-0 rounded-none p-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
      data-testid="create-folder-btn"
      title={translate(locale, 'sidebar.action.createFolder')}
      aria-label={translate(locale, 'sidebar.action.createFolder')}
      onClick={(event) => {
        event.stopPropagation()
        onCreate()
      }}
    >
      <Plus size={12} className="text-muted-foreground hover:text-foreground" />
    </Button>
  )
}
