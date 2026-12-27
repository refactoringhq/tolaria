export type MobileTimestampKind = 'date' | 'time' | 'datetime'

const pad = (value: number) => String(value).padStart(2, '0')

// Same local formats as the desktop slash menu: 2026-12-27, 09:05 and 2026-12-27 09:05.
export function formatMobileTimestamp(date: Date, kind: MobileTimestampKind): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return { date: day, time, datetime: `${day} ${time}` }[kind]
}

export function isMobileTimestampKind(action: string): action is MobileTimestampKind {
  return action === 'date' || action === 'time' || action === 'datetime'
}
