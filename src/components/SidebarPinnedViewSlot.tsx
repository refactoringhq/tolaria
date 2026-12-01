import { X } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import type { AppLocale } from '../lib/i18n'
import { translate } from '../lib/i18n'
import type { SidebarSelection, ViewFile } from '../types'

export function SidebarPinnedViewSlot({ view, locale, onSelect, onUnpin }: {
  view: ViewFile
  locale: AppLocale
  onSelect: (selection: SidebarSelection) => void
  onUnpin?: () => void
}) {
  return (
    <div className="group/pinned relative shrink-0 px-1.5 py-1" data-testid="pinned-view-slot">
      <Button type="button" variant="ghost" aria-label={view.definition.name}
        className="flex h-8 w-full items-center gap-2 rounded-md border border-[var(--sidebar-border)] bg-[var(--sidebar-item-highlight)] px-2 pr-8 text-left text-foreground shadow-[var(--shadow-sidebar)] hover:bg-[var(--sidebar-item-highlight)]"
        onClick={() => onSelect({ kind: 'view', filename: view.filename, rootPath: view.rootPath })}>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{view.definition.name}</span>
      </Button>
      <Button type="button" variant="ghost" size="icon-xs"
        aria-label={translate(locale, 'sidebar.action.unpinView')}
        title={translate(locale, 'sidebar.action.unpinView')}
        className="absolute right-2 top-2 z-10 h-5 w-5 p-0 opacity-0 group-hover/pinned:opacity-100 focus-visible:opacity-100"
        onClick={onUnpin}><X size={14} /></Button>
    </div>
  )
}
