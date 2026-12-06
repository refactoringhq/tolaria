import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import { hasCommandModifier } from './commandModifier'

describe('hasCommandModifier', () => {
  afterEach(() => vi.restoreAllMocks())

  it('accepts only Cmd on macOS', () => {
    mockMacosPlatform()

    expect(hasCommandModifier({ ctrlKey: false, metaKey: true })).toBe(true)
    expect(hasCommandModifier({ ctrlKey: true, metaKey: false })).toBe(false)
    expect(hasCommandModifier({ ctrlKey: true, metaKey: true })).toBe(false)
  })

  it('accepts either modifier elsewhere', () => {
    expect(hasCommandModifier({ ctrlKey: false, metaKey: true })).toBe(true)
    expect(hasCommandModifier({ ctrlKey: true, metaKey: false })).toBe(true)
  })
})
