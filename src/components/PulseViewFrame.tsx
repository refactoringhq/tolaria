import { CaretRight, Pulse } from '@phosphor-icons/react'
import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react'
import { useDragRegion } from '../hooks/useDragRegion'
import { type AppLocale, translate } from '../lib/i18n'
import { isMac, MACOS_TRAFFIC_LIGHT_SAFE_PADDING } from '../utils/platform'
import { GitRepositorySelect } from './GitRepositorySelect'
import type { PulseViewProps } from './PulseViewParts'

function PulseHeader({
  sidebarCollapsed,
  onExpandSidebar,
  locale = 'en',
}: Pick<PulseViewProps, 'sidebarCollapsed' | 'onExpandSidebar' | 'locale'>) {
  const { dragRegionRef, onMouseDown } = useDragRegion<HTMLDivElement>()
  const fallbackDragRegionRef = useRef<HTMLDivElement>(null)
  const headerRef = dragRegionRef ?? fallbackDragRegionRef

  useEffect(() => {
    if (dragRegionRef) return
    const header = fallbackDragRegionRef.current
    if (!header) return

    header.addEventListener('mousedown', onMouseDown)
    return () => header.removeEventListener('mousedown', onMouseDown)
  }, [dragRegionRef, onMouseDown])

  const leftPadding =
    sidebarCollapsed && isMac()
      ? `var(--tolaria-macos-traffic-light-padding, ${MACOS_TRAFFIC_LIGHT_SAFE_PADDING}px)`
      : '16px'
  const headerStyle = {
    height: 52,
    padding: '0 16px',
    '--pulse-header-left-padding': leftPadding,
    paddingLeft: 'var(--pulse-header-left-padding)',
    cursor: 'default',
  } as CSSProperties

  return (
    <div
      ref={headerRef}
      className="flex shrink-0 items-center justify-between border-b border-border"
      style={headerStyle}
      data-testid="pulse-header"
    >
      <div className="flex items-center" style={{ gap: 8 }}>
        {sidebarCollapsed && onExpandSidebar && (
          <button
            type="button"
            className="flex shrink-0 cursor-pointer items-center justify-center rounded border-none bg-transparent p-0 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            style={{ width: 24, height: 24 }}
            onClick={onExpandSidebar}
            aria-label={translate(locale, 'sidebar.action.expand')}
          >
            <CaretRight size={14} weight="bold" />
          </button>
        )}
        <Pulse size={16} className="text-[var(--accent-blue)]" />
        <span className="text-[14px] font-semibold text-foreground">{translate(locale, 'pulse.title')}</span>
      </div>
    </div>
  )
}

export function PulseRepositoryRow({
  repositories = [],
  selectedRepositoryPath = '',
  onRepositoryChange,
  locale = 'en',
}: Pick<PulseViewProps, 'repositories' | 'selectedRepositoryPath' | 'onRepositoryChange' | 'locale'>) {
  if (!onRepositoryChange) return null
  if (!selectedRepositoryPath || repositories.length <= 1) return null

  return (
    <div
      className="flex h-11 shrink-0 items-center border-b border-border px-4"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <GitRepositorySelect
        label={translate(locale, 'git.repository.select')}
        repositories={repositories}
        selectedPath={selectedRepositoryPath}
        onChange={onRepositoryChange}
        testId="pulse-repository-select"
      />
    </div>
  )
}

export function PulseFrame({
  sidebarCollapsed,
  onExpandSidebar,
  repositories,
  selectedRepositoryPath,
  onRepositoryChange,
  locale,
  children,
}: {
  sidebarCollapsed?: boolean
  onExpandSidebar?: () => void
  repositories: PulseViewProps['repositories']
  selectedRepositoryPath: PulseViewProps['selectedRepositoryPath']
  onRepositoryChange?: (path: string) => void
  locale: AppLocale
  children: ReactNode
}) {
  return (
    <div className="flex h-full flex-col overflow-hidden border-r border-[var(--sidebar-border)] bg-background">
      <PulseHeader sidebarCollapsed={sidebarCollapsed} locale={locale} onExpandSidebar={onExpandSidebar} />
      <PulseRepositoryRow
        repositories={repositories}
        selectedRepositoryPath={selectedRepositoryPath}
        locale={locale}
        onRepositoryChange={onRepositoryChange}
      />
      <div className="flex-1 overflow-y-auto">{children}</div>
    </div>
  )
}
