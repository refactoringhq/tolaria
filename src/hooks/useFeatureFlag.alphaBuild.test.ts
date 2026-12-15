import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFeatureFlag } from './useFeatureFlag'

const FLAGS = ['graph_layout', 'obsidian_bases'] as const

afterEach(() => {
  vi.unstubAllEnvs()
  for (const flag of FLAGS) localStorage.removeItem(`ff_${flag}`)
})

describe('early flags per build', () => {
  it('turns graph_layout and obsidian_bases on in Alpha builds', () => {
    vi.stubEnv('VITE_SENTRY_RELEASE', '2026.12.15-alpha.3')
    for (const flag of FLAGS) expect(readFeatureFlag(flag)).toBe(true)
  })

  it('keeps graph_layout and obsidian_bases off in Stable builds', () => {
    vi.stubEnv('VITE_SENTRY_RELEASE', '2026.12.15')
    for (const flag of FLAGS) expect(readFeatureFlag(flag)).toBe(false)
  })

  it('lets the localStorage override turn a flag off in an Alpha build', () => {
    vi.stubEnv('VITE_SENTRY_RELEASE', '2026.12.15-alpha.3')
    for (const flag of FLAGS) {
      localStorage.setItem(`ff_${flag}`, 'false')
      expect(readFeatureFlag(flag)).toBe(false)
    }
  })

  it('lets the localStorage override turn a flag on in a Stable build', () => {
    vi.stubEnv('VITE_SENTRY_RELEASE', '2026.12.15')
    for (const flag of FLAGS) {
      localStorage.setItem(`ff_${flag}`, 'true')
      expect(readFeatureFlag(flag)).toBe(true)
    }
  })
})
