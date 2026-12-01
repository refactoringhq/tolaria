import {
  ArrowSquareOut,
  CaretDown,
  CaretRight,
  FileText,
  GitCommit,
  Minus,
  PencilSimple,
  Plus,
  Pulse,
} from '@phosphor-icons/react'
import { type KeyboardEvent, useCallback, useState } from 'react'
import { cn } from '@/lib/utils'
import { useDateDisplayFormat } from '../hooks/useAppPreferences'
import { type AppLocale, translate } from '../lib/i18n'
import type { PulseCommit, PulseFile } from '../types'
import type { DateDisplayFormat } from '../utils/dateDisplay'
import type { GitRepositoryOption } from '../utils/gitRepositories'
import { relativeDate } from '../utils/noteListHelpers'
import { openExternalUrl } from '../utils/url'
import { formatDayLabel } from './PulseViewDates'

export interface PulseViewProps {
  vaultPath: string
  onOpenNote?: (relativePath: string, commitHash?: string) => void
  refreshKey?: number
  sidebarCollapsed?: boolean
  onExpandSidebar?: () => void
  repositories?: GitRepositoryOption[]
  selectedRepositoryPath?: string
  onRepositoryChange?: (path: string) => void
  locale?: AppLocale
  scopedNotePaths?: string[]
}

const STATUS_ICON = {
  added: Plus,
  modified: PencilSimple,
  deleted: Minus,
} as const

const STATUS_COLOR = {
  added: 'var(--accent-green)',
  modified: 'var(--accent-orange)',
  deleted: 'var(--destructive)',
} as const

const PULSE_ROW_FOCUS_CLASS_NAME =
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus-halo focus-visible:ring-inset'
const PULSE_EDGE_TO_EDGE_ROW_CLASS_NAME = '-mx-4 rounded-none px-4'

function SummaryBadges({ added, modified, deleted }: { added: number; modified: number; deleted: number }) {
  return (
    <div className="flex items-center" style={{ gap: 8 }}>
      {added > 0 && (
        <span className="text-[11px] font-medium" style={{ color: STATUS_COLOR.added }}>
          +{added}
        </span>
      )}
      {modified > 0 && (
        <span className="text-[11px] font-medium" style={{ color: STATUS_COLOR.modified }}>
          ~{modified}
        </span>
      )}
      {deleted > 0 && (
        <span className="text-[11px] font-medium" style={{ color: STATUS_COLOR.deleted }}>
          -{deleted}
        </span>
      )}
    </div>
  )
}

function handleActivationKey(event: KeyboardEvent<HTMLElement>, action: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  action()
}

function FileItem({
  file,
  commitHash,
  onOpenNote,
}: {
  file: PulseFile
  commitHash: string
  onOpenNote?: (path: string, commitHash?: string) => void
}) {
  const Icon = STATUS_ICON[file.status] ?? FileText
  const color = STATUS_COLOR[file.status] ?? 'var(--muted-foreground)'
  const handleOpen = useCallback(() => {
    onOpenNote?.(file.path, commitHash)
  }, [commitHash, file.path, onOpenNote])

  return (
    <button
      type="button"
      className={cn(
        'flex w-full items-center rounded text-left transition-colors hover:bg-accent focus-visible:bg-accent disabled:cursor-default disabled:hover:bg-transparent',
        PULSE_ROW_FOCUS_CLASS_NAME,
      )}
      style={{ gap: 6, padding: '3px 8px' }}
      onClick={handleOpen}
      onKeyDown={(event) => handleActivationKey(event, handleOpen)}
      title={file.path}
      disabled={!onOpenNote}
    >
      <Icon size={12} style={{ color, flexShrink: 0 }} weight="bold" />
      <span
        className={`truncate text-[12px] ${file.status === 'deleted' ? 'text-muted-foreground line-through' : 'text-foreground'}`}
      >
        {file.title}
      </span>
    </button>
  )
}

function CommitSummary({
  commit,
  locale,
  dateDisplayFormat,
  expanded,
  onToggle,
}: {
  commit: PulseCommit
  locale: AppLocale
  dateDisplayFormat: DateDisplayFormat
  expanded: boolean
  onToggle: () => void
}) {
  const commitUrl = commit.githubUrl
  return (
    <div className="flex items-start" style={{ gap: 8 }}>
      <button
        type="button"
        className={cn(
          'flex min-w-0 flex-1 items-start justify-between border-none bg-transparent py-2 text-left transition-colors',
          PULSE_ROW_FOCUS_CLASS_NAME,
          PULSE_EDGE_TO_EDGE_ROW_CLASS_NAME,
          expanded ? 'bg-muted' : 'hover:bg-muted focus-visible:bg-muted',
        )}
        style={{ gap: 8 }}
        onClick={onToggle}
        onKeyDown={(event) => handleActivationKey(event, onToggle)}
      >
        <CommitDetails commit={commit} locale={locale} dateDisplayFormat={dateDisplayFormat} showHash={!commitUrl} />
      </button>
      {commitUrl && <CommitExternalLink url={commitUrl} shortHash={commit.shortHash} locale={locale} />}
    </div>
  )
}

function CommitDetails({
  commit,
  locale,
  dateDisplayFormat,
  showHash,
}: {
  commit: PulseCommit
  locale: AppLocale
  dateDisplayFormat: DateDisplayFormat
  showHash: boolean
}) {
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-0.5 flex items-center" style={{ gap: 6 }}>
        <GitCommit size={13} className="text-muted-foreground" />
        <span className="truncate text-[13px] font-medium text-foreground">{commit.message}</span>
      </div>
      <div className="flex items-center" style={{ gap: 8 }}>
        <span className="text-[11px] text-muted-foreground">
          {relativeDate(commit.date, dateDisplayFormat, locale)}
        </span>
        {showHash && <span className="text-[11px] font-mono text-muted-foreground">{commit.shortHash}</span>}
        <SummaryBadges added={commit.added} modified={commit.modified} deleted={commit.deleted} />
      </div>
    </div>
  )
}

function CommitExternalLink({ url, shortHash, locale }: { url: string; shortHash: string; locale: AppLocale }) {
  return (
    <a
      className="mt-2 flex shrink-0 items-center text-[11px] font-mono text-[var(--accent-blue)] no-underline hover:underline"
      style={{ gap: 3 }}
      href={url}
      onClick={(event) => {
        event.preventDefault()
        void openExternalUrl(url)
      }}
      title={translate(locale, 'pulse.openOnGitHub')}
    >
      {shortHash}
      <ArrowSquareOut size={10} />
    </a>
  )
}

function CommitCard({
  commit,
  locale,
  onOpenNote,
}: {
  commit: PulseCommit
  locale: AppLocale
  onOpenNote?: (path: string, commitHash?: string) => void
}) {
  const dateDisplayFormat = useDateDisplayFormat()
  const [expanded, setExpanded] = useState(false)
  const Chevron = expanded ? CaretDown : CaretRight
  const toggleExpanded = useCallback(() => setExpanded((value) => !value), [])
  return (
    <div className="border-b border-border px-4 py-2">
      <div className="flex items-start" style={{ gap: 8 }}>
        <div className="min-w-0 flex-1">
          <CommitSummary
            commit={commit}
            locale={locale}
            dateDisplayFormat={dateDisplayFormat}
            expanded={expanded}
            onToggle={toggleExpanded}
          />
        </div>
        <button
          type="button"
          className="mt-2 flex shrink-0 cursor-pointer items-center justify-center rounded border-none bg-transparent p-0 text-muted-foreground hover:text-foreground"
          style={{ width: 20, height: 20 }}
          onClick={toggleExpanded}
          aria-label={translate(locale, expanded ? 'pulse.collapseFiles' : 'pulse.expandFiles')}
        >
          <Chevron size={12} />
        </button>
      </div>
      {expanded && commit.files.length > 0 && (
        <div style={{ marginTop: 6, marginLeft: 4 }}>
          {commit.files.map((file) => (
            <FileItem key={file.path} file={file} commitHash={commit.hash} onOpenNote={onOpenNote} />
          ))}
        </div>
      )}
    </div>
  )
}

function DayGroup({
  label,
  commits,
  locale,
  onOpenNote,
}: {
  label: string
  commits: PulseCommit[]
  locale: AppLocale
  onOpenNote?: (path: string, commitHash?: string) => void
}) {
  const [collapsed, setCollapsed] = useState(false)
  const Chevron = collapsed ? CaretRight : CaretDown
  const toggleCollapsed = useCallback(() => setCollapsed((value) => !value), [])

  return (
    <div>
      <button
        type="button"
        className={cn(
          'flex w-full cursor-pointer select-none items-center border-0 border-b border-border bg-muted text-left transition-colors hover:bg-muted focus-visible:bg-muted',
          PULSE_ROW_FOCUS_CLASS_NAME,
        )}
        style={{ padding: '6px 16px', gap: 6 }}
        aria-expanded={!collapsed}
        onClick={toggleCollapsed}
        onKeyDown={(event) => handleActivationKey(event, toggleCollapsed)}
      >
        <Chevron size={12} className="text-muted-foreground" />
        <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
        <span className="text-[11px] text-muted-foreground">
          (
          {translate(locale, 'pulse.commitCount', {
            count: commits.length,
            label: translate(locale, commits.length === 1 ? 'pulse.commitSingular' : 'pulse.commitPlural'),
          })}
          )
        </span>
      </button>
      {!collapsed &&
        commits.map((commit) => (
          <CommitCard key={commit.hash} commit={commit} locale={locale} onOpenNote={onOpenNote} />
        ))}
    </div>
  )
}

export function EmptyState({ locale = 'en' }: { locale?: AppLocale }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-muted-foreground" style={{ padding: 32 }}>
      <Pulse size={32} style={{ marginBottom: 8, opacity: 0.5 }} />
      <p className="text-[13px]">{translate(locale, 'pulse.noActivity')}</p>
      <p className="text-[12px]" style={{ marginTop: 4 }}>
        {translate(locale, 'pulse.emptyDescription')}
      </p>
    </div>
  )
}

function ErrorState({ message, locale = 'en', onRetry }: { message: string; locale?: AppLocale; onRetry: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-muted-foreground" style={{ padding: 32 }}>
      <p className="text-[13px]">{message}</p>
      <button
        type="button"
        className="mt-2 cursor-pointer rounded border border-border bg-transparent px-3 py-1 text-[12px] text-foreground transition-colors hover:bg-accent"
        onClick={onRetry}
      >
        {translate(locale, 'pulse.retry')}
      </button>
    </div>
  )
}

export function PulseFeed(options: {
  commits: PulseCommit[]
  dayGroups: Map<string, PulseCommit[]>
  loading: boolean
  loadingMore: boolean
  error: string | null
  locale: AppLocale
  dateDisplayFormat: DateDisplayFormat
  onOpenNote?: (path: string, commitHash?: string) => void
  onRetry: () => void
  sentinelRef: React.RefObject<HTMLDivElement | null>
}) {
  const {
    commits,
    dayGroups,
    loading,
    loadingMore,
    error,
    locale,
    dateDisplayFormat,
    onOpenNote,
    onRetry,
    sentinelRef,
  } = options
  if (loading) {
    return (
      <div className="flex items-center justify-center" style={{ padding: 32 }}>
        <span className="text-[13px] text-muted-foreground">{translate(locale, 'pulse.loadingActivity')}</span>
      </div>
    )
  }

  if (error) {
    return <ErrorState message={error} locale={locale} onRetry={onRetry} />
  }

  if (commits.length === 0) {
    return <EmptyState locale={locale} />
  }

  return (
    <>
      {Array.from(dayGroups.entries()).map(([day, dayCommits]) => (
        <DayGroup
          key={day}
          label={formatDayLabel(day, locale, dateDisplayFormat)}
          commits={dayCommits}
          locale={locale}
          onOpenNote={onOpenNote}
        />
      ))}
      <div ref={sentinelRef} style={{ height: 1 }} />
      {loadingMore && <LoadingMoreIndicator locale={locale} />}
    </>
  )
}

function LoadingMoreIndicator({ locale }: { locale: AppLocale }) {
  return (
    <div className="flex items-center justify-center" style={{ padding: 12 }}>
      <span className="text-[12px] text-muted-foreground">{translate(locale, 'pulse.loading')}</span>
    </div>
  )
}
