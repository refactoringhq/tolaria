import { Archive, FileText, Tray } from '@phosphor-icons/react'
import type { SidebarSelection } from '../../types'
import { NavItem, SIDEBAR_COUNT_PILL_IDLE_CLASS } from '../SidebarParts'
import { isSelectionActive } from '../../utils/sidebarSelection'
import { translate, type AppLocale } from '../../lib/i18n'

interface SidebarTopNavProps {
  selection: SidebarSelection
  onSelect: (selection: SidebarSelection) => void
  showInbox: boolean
  inboxCount: number
  activeCount: number
  archivedCount: number
  locale?: AppLocale
  loading?: boolean
  hideEmpty?: boolean
  hideAllNotes?: boolean
}

function showsCountedRow(hideEmpty: boolean, loading: boolean, count: number): boolean {
  return !hideEmpty || loading || count > 0
}

export function SidebarTopNav(options: SidebarTopNavProps) {
  const { selection, onSelect, showInbox, inboxCount, activeCount, archivedCount, locale = 'en', loading = false, hideEmpty = false, hideAllNotes = false } = options
  return (
    <div className="border-b border-border" data-testid="sidebar-top-nav" style={{ padding: '4px 6px' }}>
      {showInbox && showsCountedRow(hideEmpty, loading, inboxCount) && (
        <NavItem
          icon={Tray}
          label={translate(locale, 'sidebar.nav.inbox')}
          count={inboxCount}
          countLoading={loading}
          isActive={isSelectionActive(selection, {
            kind: 'filter',
            filter: 'inbox',
          })}
          badgeClassName={SIDEBAR_COUNT_PILL_IDLE_CLASS}
          activeBadgeClassName="bg-primary text-primary-foreground"
          onClick={() => onSelect({ kind: 'filter', filter: 'inbox' })}
        />
      )}
      {!hideAllNotes && showsCountedRow(hideEmpty, loading, activeCount) && <NavItem
        icon={FileText}
        label={translate(locale, 'sidebar.nav.allNotes')}
        count={activeCount}
        countLoading={loading}
        isActive={isSelectionActive(selection, {
          kind: 'filter',
          filter: 'all',
        })}
        badgeClassName={SIDEBAR_COUNT_PILL_IDLE_CLASS}
        activeBadgeClassName="bg-primary text-primary-foreground"
        onClick={() => onSelect({ kind: 'filter', filter: 'all' })}
      />}
      {showsCountedRow(hideEmpty, loading, archivedCount) && <NavItem
        icon={Archive}
        label={translate(locale, 'sidebar.nav.archive')}
        count={archivedCount}
        countLoading={loading}
        isActive={isSelectionActive(selection, {
          kind: 'filter',
          filter: 'archived',
        })}
        badgeClassName={SIDEBAR_COUNT_PILL_IDLE_CLASS}
        activeBadgeClassName="bg-primary text-primary-foreground"
        onClick={() => onSelect({ kind: 'filter', filter: 'archived' })}
      />}
    </div>
  )
}
