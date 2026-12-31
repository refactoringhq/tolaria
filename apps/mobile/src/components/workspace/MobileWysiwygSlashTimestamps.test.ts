import { describe, expect, it } from 'vitest'
import { formatMobileTimestamp, isMobileTimestampKind } from './MobileWysiwygSlashTimestamps'

describe('mobile slash timestamps', () => {
  const lateEvening = new Date(2027, 0, 3, 23, 59, 59)

  it('formats the local date and 24-hour time like the desktop slash menu', () => {
    expect(formatMobileTimestamp(lateEvening, 'date')).toBe('2027-01-03')
    expect(formatMobileTimestamp(lateEvening, 'time')).toBe('23:59')
    expect(formatMobileTimestamp(lateEvening, 'datetime')).toBe('2027-01-03 23:59')
  })

  it('recognises only the timestamp slash actions', () => {
    expect(['date', 'time', 'datetime'].every(isMobileTimestampKind)).toBe(true)
    expect(['table', 'heading1', 'paragraph'].some(isMobileTimestampKind)).toBe(false)
  })
})
