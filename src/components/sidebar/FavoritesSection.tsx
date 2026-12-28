import { useCallback, useMemo, type MouseEvent } from 'react'
import type { VaultEntry, SidebarSelection } from '../../types'
import { DndContext, PointerSensor, closestCenter, type DragEndEvent, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { buildTypeEntryMap } from '../../utils/typeColors'
import { favoriteIconStyle } from './favoriteIcon'
import { NoteTitleIcon } from '../NoteTitleIcon'
import { isSelectionActive } from '../../utils/sidebarSelection'
import { SidebarGroupHeader } from './SidebarGroupHeader'
import { SIDEBAR_ITEM_HOVER_CLASS, SIDEBAR_ITEM_PADDING, SIDEBAR_SECTION_CONTENT_PADDING_BOTTOM, type SidebarItemStyle } from './sidebarStyles'
import { translate, type AppLocale } from '../../lib/i18n'
import { useContextMenu } from '../useContextMenu'
import { FavoriteContextMenu } from './FavoriteContextMenu'

interface FavoritesSectionProps {
  entries: VaultEntry[]
  selection: SidebarSelection
  onSelect: (selection: SidebarSelection) => void
  onSelectNote?: (entry: VaultEntry) => void
  onReorder?: (orderedPaths: string[]) => void
  onPin?: (path: string) => void
  collapsed: boolean
  locale?: AppLocale
  onToggle: () => void
}

function SortableFavoriteItem({
  entry,
  isActive,
  onSelect,
  onContextMenu,
  sortable,
  typeEntryMap,
}: {
  entry: VaultEntry
  isActive: boolean
  onSelect: () => void
  onContextMenu?: (event: MouseEvent) => void
  /** False where the vault can only be read: the favorites then keep their order. */
  sortable: boolean
  typeEntryMap: Record<string, VaultEntry>
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: entry.path,
    disabled: !sortable,
  })
  const { icon, color: typeColor } = favoriteIconStyle(entry, typeEntryMap)
  const rowStyle: SidebarItemStyle = {
    padding: SIDEBAR_ITEM_PADDING.withCount,
    borderRadius: 'var(--radius-xl)',
    gap: 4,
    ...(isActive ? { background: 'var(--sidebar-item-highlight)', boxShadow: 'var(--shadow-sidebar)' } : {}),
  }

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      {...(sortable ? { ...attributes, ...listeners } : undefined)}
    >
      <button
        type="button"
        className={`group/section group/sidebar-row flex cursor-pointer select-none items-center justify-between rounded transition-colors ${SIDEBAR_ITEM_HOVER_CLASS} w-full`}
        style={rowStyle}
        onClick={onSelect}
        onContextMenu={onContextMenu}
      >
        <div className="flex min-w-0 flex-1 items-center" style={{ gap: 4 }}>
          <NoteTitleIcon icon={icon} size={16} color={typeColor} />
          <span
            className="min-w-0 truncate border-0 bg-transparent p-0 text-left text-[13px] font-medium text-foreground"
            style={{ marginLeft: 4 }}
          >
            {entry.title}
          </span>
        </div>
      </button>
    </div>
  )
}

function sortFavorites(entries: VaultEntry[]) {
  return entries
    .filter((entry) => entry.favorite && !entry.archived)
    .sort((a, b) => (a.favoriteIndex ?? Infinity) - (b.favoriteIndex ?? Infinity))
}

function reorderFavoriteIds(favoriteIds: string[], event: DragEndEvent) {
  const { active, over } = event
  if (!over || active.id === over.id) return null
  const oldIndex = favoriteIds.indexOf(active.id as string)
  const newIndex = favoriteIds.indexOf(over.id as string)
  if (oldIndex === -1 || newIndex === -1) return null
  return arrayMove(favoriteIds, oldIndex, newIndex)
}


function useFavoritePinMenu(onPin?: (path: string) => void) {
  const { closeContextMenu, contextMenu, contextMenuRef, openContextMenuFromPointer } = useContextMenu<string>()
  const openMenu = useCallback(
    (path: string, event: MouseEvent) => {
      if (onPin) openContextMenuFromPointer(path, event)
    },
    [onPin, openContextMenuFromPointer],
  )
  const pinTarget = useCallback(() => {
    if (contextMenu) onPin?.(contextMenu.target)
    closeContextMenu()
  }, [closeContextMenu, contextMenu, onPin])
  return { contextMenuPos: contextMenu?.pos ?? null, contextMenuRef, openMenu, pinTarget }
}

export function FavoritesSection(options: FavoritesSectionProps) {
  const { entries, selection, onSelect, onSelectNote, onReorder, onPin, collapsed, locale = 'en', onToggle } = options
  const favorites = useMemo(() => sortFavorites(entries), [entries])
  const favoriteIds = useMemo(() => favorites.map((entry) => entry.path), [favorites])
  const typeEntryMap = useMemo(() => buildTypeEntryMap(entries), [entries])
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const pinMenu = useFavoritePinMenu(onPin)

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
    const reordered = reorderFavoriteIds(favoriteIds, event)
    if (reordered) onReorder?.(reordered)
    },
    [favoriteIds, onReorder],
  )

  const handleFavoriteSelect = useCallback(
    (entry: VaultEntry) => {
    if (onSelectNote) {
      void onSelectNote(entry)
      return
    }

    onSelect({ kind: 'filter', filter: 'favorites' })
    },
    [onSelect, onSelectNote],
  )

  if (favorites.length === 0) return null

  return (
    <div style={{ padding: '0 6px' }}>
      <SidebarGroupHeader
        label={translate(locale, 'sidebar.group.favorites')}
        collapsed={collapsed}
        onToggle={onToggle}
        count={favorites.length}
      />
      {!collapsed && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={favoriteIds} strategy={verticalListSortingStrategy}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                paddingBottom: SIDEBAR_SECTION_CONTENT_PADDING_BOTTOM,
              }}
            >
              {favorites.map((entry) => (
                <SortableFavoriteItem
                  key={entry.path}
                  entry={entry}
                  isActive={isSelectionActive(selection, {
                    kind: 'entity',
                    entry,
                  })}
                  sortable={onReorder !== undefined}
                  typeEntryMap={typeEntryMap}
                  onSelect={() => handleFavoriteSelect(entry)}
                  onContextMenu={(event) => pinMenu.openMenu(entry.path, event)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
      <FavoriteContextMenu
        pos={pinMenu.contextMenuPos}
        locale={locale}
        innerRef={pinMenu.contextMenuRef}
        onPin={pinMenu.pinTarget}
      />
    </div>
  )
}
