import type { ReactNode } from 'react'
import type { FolderFileActions } from '../../hooks/useFileActions'
import type { AppLocale } from '../../lib/i18n'
import type { FolderCreationParent, FolderNode, SidebarSelection, VaultEntry, ViewDefinition, ViewFile } from '../../types'
import type { AllNotesFileVisibility } from '../../utils/allNotesFileVisibility'

export interface SidebarProps {
  /** The window's own row, with the toggle and the arrows; a browser window has none. */
  titleBar?: boolean
  workspaceHeader?: ReactNode
  utilities?: ReactNode
  entries: VaultEntry[]
  typeDefinitions?: VaultEntry[]
  isPinnedView?: boolean
  selection: SidebarSelection
  onSelect: (selection: SidebarSelection) => void
  onSelectNote?: (entry: VaultEntry) => void
  onCreateType?: (type: string) => void
  onCreateNewType?: () => void
  onCustomizeType?: (typeName: string, icon: string, color: string) => void
  onUpdateTypeTemplate?: (typeName: string, template: string) => void
  onReorderSections?: (orderedTypes: { typeName: string; order: number }[]) => void
  onRenameSection?: (typeName: string, label: string) => void
  onDeleteType?: (typeName: string) => void
  onToggleTypeVisibility?: (typeName: string, typeEntryPath?: string) => void
  onSelectFavorite?: (entry: VaultEntry) => void
  onReorderFavorites?: (orderedPaths: string[]) => void
  /** Every favorite of the vault, so any of them can be pinned while another item is pinned. */
  favoriteEntries?: VaultEntry[]
  pinnedFavorite?: VaultEntry | null
  onPinFavorite?: (path: string) => void
  views?: ViewFile[]
  onCreateView?: () => void
  onEditView?: (filename: string, rootPath?: string) => void
  onDeleteView?: (filename: string, rootPath?: string) => void
  onUpdateViewDefinition?: (filename: string, patch: Partial<ViewDefinition>, rootPath?: string) => void
  onReorderViews?: (orderedFilenames: string[]) => void
  pinnedView?: ViewFile | null
  onPinView?: (filename: string, rootPath?: string) => void
  onUnpinView?: () => void
  folders?: FolderNode[]
  onCreateFolder?: (name: string, parent?: FolderCreationParent) => Promise<boolean> | boolean
  onRenameFolder?: (folderPath: string, nextName: string, rootPath?: string) => Promise<boolean> | boolean
  onDeleteFolder?: (folderPath: string, rootPath?: string) => void
  folderFileActions?: FolderFileActions
  renamingFolderPath?: string | null
  onStartRenameFolder?: (folderPath: string, rootPath?: string) => void
  onCancelRenameFolder?: () => void
  onCanDropNoteOnFolder?: (notePath: string, folderPath: string) => boolean
  onMoveNoteToFolder?: (notePath: string, folderPath: string) => Promise<unknown> | unknown
  vaultRootPath?: string
  workspaceOrder?: readonly string[]
  showInbox?: boolean
  inboxCount?: number
  allNotesFileVisibility?: AllNotesFileVisibility
  pluralizeTypeLabels?: boolean
  locale?: AppLocale
  onCollapse?: () => void
  onGoBack?: () => void
  onGoForward?: () => void
  canGoBack?: boolean
  canGoForward?: boolean
  loading?: boolean
}
