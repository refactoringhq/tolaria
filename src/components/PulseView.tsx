import { memo, useMemo } from 'react'
import { useDateDisplayFormat } from '../hooks/useAppPreferences'
import { scopePulseCommits } from '../utils/scopedPulseCommits'
import { groupCommitsByDay } from './PulseViewDates'
import { PulseFrame } from './PulseViewFrame'
import { PulseFeed, type PulseViewProps } from './PulseViewParts'
import { usePulsePagination } from './usePulsePagination'
import { usePulseState } from './usePulseState'

export const PulseView = memo(function PulseView(options: PulseViewProps) {
  const dateDisplayFormat = useDateDisplayFormat()
  const {
    vaultPath,
    onOpenNote,
    refreshKey = 0,
    sidebarCollapsed,
    onExpandSidebar,
    repositories,
    selectedRepositoryPath,
    onRepositoryChange,
    locale = 'en',
    scopedNotePaths,
  } = options
  const pulseState = usePulseState({ vaultPath, locale, refreshKey })

  usePulsePagination({ vaultPath, ...pulseState })

  const displayedCommits = useMemo(
    () => scopePulseCommits(pulseState.commits, scopedNotePaths, vaultPath),
    [pulseState.commits, scopedNotePaths, vaultPath],
  )
  const dayGroups = groupCommitsByDay(displayedCommits)

  return (
    <PulseFrame
      sidebarCollapsed={sidebarCollapsed}
      onExpandSidebar={onExpandSidebar}
      repositories={repositories}
      selectedRepositoryPath={selectedRepositoryPath}
      onRepositoryChange={onRepositoryChange}
      locale={locale}
    >
      <PulseFeed
        commits={displayedCommits}
        dayGroups={dayGroups}
        loading={pulseState.loading}
        loadingMore={pulseState.loadingMore}
        error={pulseState.error}
        locale={locale}
        dateDisplayFormat={dateDisplayFormat}
        onOpenNote={onOpenNote}
        onRetry={pulseState.retryLoad}
        sentinelRef={pulseState.sentinelRef}
      />
    </PulseFrame>
  )
})
