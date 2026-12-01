import { type AppLocale, translate } from '../lib/i18n'
import type { PulseCommit } from '../types'
import { type DateDisplayFormat, formatDateValueForDisplay } from '../utils/dateDisplay'

function formatDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function groupCommitsByDay(commits: PulseCommit[]): Map<string, PulseCommit[]> {
  const groups = new Map<string, PulseCommit[]>()
  for (const commit of commits) {
    const key = formatDateKey(new Date(commit.date * 1000))
    const existing = groups.get(key)
    if (existing) {
      existing.push(commit)
    } else {
      groups.set(key, [commit])
    }
  }
  return groups
}

function isToday(dateKey: string): boolean {
  return dateKey === formatDateKey(new Date())
}

function isYesterday(dateKey: string): boolean {
  return dateKey === formatDateKey(new Date(Date.now() - 86400000))
}

export function formatDayLabel(dateKey: string, locale: AppLocale, dateDisplayFormat: DateDisplayFormat): string {
  if (isToday(dateKey)) return translate(locale, 'pulse.today')
  if (isYesterday(dateKey)) return translate(locale, 'pulse.yesterday')

  return formatDateValueForDisplay(dateKey, dateDisplayFormat, locale)
}
