import { Funnel, WarningCircle } from '@phosphor-icons/react'
import { type ButtonHTMLAttributes, type RefObject, useMemo } from 'react'
import { cn } from '@/lib/utils'
import { translate, type AppLocale } from '../../lib/i18n'
import type { VaultEntry, ViewDefinition, ViewFile } from '../../types'
import { baseViewWarningDetails, isReadOnlyView } from '../../utils/baseViews'
import { filterEntriesForViewFile } from '../../utils/noteListHelpers'
import { ACCENT_COLORS } from '../../utils/typeColors'
import { NoteTitleIcon } from '../NoteTitleIcon'
import { SIDEBAR_COUNT_PILL_IDLE_CLASS, SidebarCountPill } from '../SidebarParts'
import { ViewContextMenu, ViewCustomizePanel, ViewRenameInput } from './SidebarViewActions'
import { SIDEBAR_COUNT_ACTIVE_CLASS, SIDEBAR_COUNT_HOVER_CLASS, SIDEBAR_ITEM_HOVER_CLASS, SIDEBAR_ITEM_PADDING, type SidebarItemStyle } from './sidebarStyles'
import { useSidebarViewItemInteractions } from './useSidebarViewItemInteractions'

interface ViewAccent {
  color: string
}

interface SidebarViewItemProps {
  view: ViewFile
  isActive: boolean
  onSelect: () => void
  onEditView?: (filename: string, rootPath?: string) => void
  onDeleteView?: (filename: string, rootPath?: string) => void
  onUpdateViewDefinition?: (filename: string, patch: Partial<ViewDefinition>, rootPath?: string) => void
  onPinView?: (filename: string, rootPath?: string) => void
  dragHandleProps?: ButtonHTMLAttributes<HTMLButtonElement>
  entries: VaultEntry[]
  locale?: AppLocale
}

type SidebarViewInteractions = ReturnType<typeof useSidebarViewItemInteractions>

interface SidebarViewRowProps {
  view: ViewFile
  isActive: boolean
  onSelect: () => void
  dragHandleProps?: ButtonHTMLAttributes<HTMLButtonElement>
  count: number
  locale: AppLocale
  accent: ViewAccent | null
  rowRef: SidebarViewInteractions['rowRef']
  isRenaming: boolean
  setIsRenaming: SidebarViewInteractions['setIsRenaming']
  handleRenameSubmit: SidebarViewInteractions['handleRenameSubmit']
  handleContextMenu: SidebarViewInteractions['handleContextMenu']
  startRename: SidebarViewInteractions['startRename']
  handleRowKeyDown: SidebarViewInteractions['handleRowKeyDown']
}

interface SidebarViewMenusProps {
  view: ViewFile
  locale: AppLocale
  onEditView?: SidebarViewItemProps['onEditView']
  onDeleteView?: SidebarViewItemProps['onDeleteView']
  onUpdateViewDefinition?: SidebarViewItemProps['onUpdateViewDefinition']
  onPinView?: SidebarViewItemProps['onPinView']
  contextMenuPos: SidebarViewInteractions['contextMenuPos']
  contextMenuRef: SidebarViewInteractions['contextMenuRef']
  customizePos: SidebarViewInteractions['customizePos']
  customizeRef: SidebarViewInteractions['customizeRef']
  closeCustomize: SidebarViewInteractions['closeCustomize']
  handleCustomize: SidebarViewInteractions['handleCustomize']
  handleDelete: SidebarViewInteractions['handleDelete']
  handleEdit: SidebarViewInteractions['handleEdit']
}

function resolveViewAccent(color: string | null): ViewAccent | null {
  const colorKey = color?.trim().toLowerCase()
  if (!colorKey) return null
  const accent = ACCENT_COLORS.find((candidate) => candidate.key === colorKey)
  if (!accent) return null
  return {
    color: accent.css,
  }
}

function getViewRowStyle(showCount: boolean): SidebarItemStyle {
  return {
    padding: showCount ? SIDEBAR_ITEM_PADDING.withCount : SIDEBAR_ITEM_PADDING.regular,
    borderRadius: 'var(--radius-xl)',
  }
}

function ViewIcon({ icon, isActive, accent }: { icon: string | null; isActive: boolean; accent: ViewAccent | null }) {
  if (icon) return <NoteTitleIcon icon={icon} size={16} color={accent?.color} />
  return (
    <Funnel size={16} weight={isActive ? 'fill' : 'regular'} style={accent ? { color: accent.color } : undefined} />
  )
}

function ViewCountChip({ count, isActive }: { count: number; isActive: boolean }) {
  if (count <= 0) return null
  return (
    <SidebarCountPill
      count={count}
      className={cn(isActive ? SIDEBAR_COUNT_ACTIVE_CLASS : SIDEBAR_COUNT_PILL_IDLE_CLASS, SIDEBAR_COUNT_HOVER_CLASS)}
      testId="view-count-chip"
    />
  )
}

type ViewWriteHandlers = Pick<SidebarViewItemProps, 'onEditView' | 'onDeleteView' | 'onUpdateViewDefinition'>

/** `.base` Views are read-only, so their rows offer no edit, rename, customize or delete. */
function writableViewHandlers(view: ViewFile, handlers: ViewWriteHandlers): ViewWriteHandlers {
  return isReadOnlyView(view) ? {} : handlers
}

function ViewWarningIcon({ view, locale }: { view: ViewFile; locale: AppLocale }) {
  const details = baseViewWarningDetails(view)
  if (details === null) return null
  const label = translate(locale, 'sidebar.view.baseWarning', { details })
  return (
    <span role="img" aria-label={label} title={label} className="shrink-0 text-[var(--accent-orange)]" data-testid="view-warning">
      <WarningCircle size={14} weight="fill" />
    </span>
  )
}

function SidebarViewRowAsHtml(options: SidebarViewRowProps) {
  const { view, isActive, onSelect, dragHandleProps, count, locale, accent, rowRef, isRenaming, setIsRenaming, handleRenameSubmit, handleContextMenu, startRename, handleRowKeyDown } = options
  const showCount = count > 0
  const rowClassName = cn('group/sidebar-row flex cursor-pointer select-none items-center gap-2 rounded text-foreground transition-colors', isActive ? 'bg-[var(--sidebar-item-highlight)] shadow-[var(--shadow-sidebar)]' : 'bg-transparent', SIDEBAR_ITEM_HOVER_CLASS)
  const rowStyle = getViewRowStyle(showCount)
  if (isRenaming) {
    return (
      <div ref={rowRef as RefObject<HTMLDivElement>} className={rowClassName} style={rowStyle}>
        <ViewIcon icon={view.definition.icon} isActive={isActive} accent={accent} />
        <ViewRenameInput
          initialValue={view.definition.name}
          locale={locale}
          onCancel={() => setIsRenaming(false)}
          onSubmit={handleRenameSubmit}
        />
      </div>
    )
  }
  return (
    <button
      ref={(node) => { rowRef.current = node }}
      type="button"
      className={`${rowClassName} w-full border-0 text-left`}
      style={rowStyle}
      {...dragHandleProps}
      onClick={onSelect}
      onContextMenu={handleContextMenu}
      onDoubleClick={startRename}
      onKeyDown={handleRowKeyDown}
    >
      <ViewIcon icon={view.definition.icon} isActive={isActive} accent={accent} />
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{view.definition.name}</span>
      <ViewWarningIcon view={view} locale={locale} />
      <ViewCountChip count={count} isActive={isActive} />
    </button>
  )
}

function SidebarViewMenus(options: SidebarViewMenusProps) {
  const { view, locale, onEditView, onDeleteView, onUpdateViewDefinition, contextMenuPos, contextMenuRef, customizePos, customizeRef, closeCustomize, handleCustomize, handleDelete, handleEdit, onPinView } = options
  return (
    <>
      <ViewContextMenu
        pos={contextMenuPos}
        canCustomize={!!onUpdateViewDefinition}
        canDelete={!!onDeleteView}
        canEdit={!!onEditView}
        canPin={!!onPinView}
        innerRef={contextMenuRef}
        locale={locale}
        onCustomize={handleCustomize}
        onDelete={handleDelete}
        onEdit={handleEdit}
        onPin={() => {
          const rootPath = view.rootPath ?? view.workspace?.path
          if (rootPath) onPinView?.(view.filename, rootPath)
          else onPinView?.(view.filename)
        }}
      />
      <ViewCustomizePanel
        pos={customizePos}
        view={view}
        innerRef={customizeRef}
        locale={locale}
        onClose={closeCustomize}
        onUpdateViewDefinition={onUpdateViewDefinition}
      />
    </>
  )
}

export function SidebarViewItem(options: SidebarViewItemProps) {
  const { view, isActive, onSelect, onPinView, dragHandleProps, entries, locale = 'en' } = options
  const { onEditView, onDeleteView, onUpdateViewDefinition } = writableViewHandlers(view, options)
  const count = useMemo(() => filterEntriesForViewFile(entries, view).length, [entries, view])
  const accent = resolveViewAccent(view.definition.color)
  const interactions = useSidebarViewItemInteractions({
    view,
    onSelect,
    onEditView,
    onDeleteView,
    onUpdateViewDefinition,
    onPinView,
  })
  const {
    closeCustomize,
    contextMenuPos,
    contextMenuRef,
    customizePos,
    customizeRef,
    handleContextMenu,
    handleCustomize,
    handleDelete,
    handleEdit,
    handleRenameSubmit,
    handleRowKeyDown,
    isRenaming,
    rowRef,
    setIsRenaming,
    startRename,
  } = interactions

  return (
    <div className="relative">
      <SidebarViewRowAsHtml {...{ view, isActive, onSelect, dragHandleProps, count, locale, accent, rowRef, isRenaming, setIsRenaming, handleRenameSubmit, handleContextMenu, startRename, handleRowKeyDown }} />
      <SidebarViewMenus {...{ view, locale, onEditView, onDeleteView, onUpdateViewDefinition, onPinView, contextMenuPos, contextMenuRef, customizePos, customizeRef, closeCustomize, handleCustomize, handleDelete, handleEdit }} />
    </div>
  )
}
