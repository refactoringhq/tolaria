import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import { isLineBreakShortcut } from './inlineWikilinkInputEvents'

function keyDown(init: KeyboardEventInit): ReactKeyboardEvent<HTMLDivElement> {
  const nativeEvent = new KeyboardEvent('keydown', init)
  return Object.assign(nativeEvent, { nativeEvent }) as unknown as ReactKeyboardEvent<HTMLDivElement>
}

describe('isLineBreakShortcut', () => {
  afterEach(() => vi.restoreAllMocks())

  it('accepts Option+Return on macOS only', () => {
    const event = keyDown({ altKey: true, key: 'Enter' })

    expect(isLineBreakShortcut(event, false)).toBe(false)
    mockMacosPlatform()
    expect(isLineBreakShortcut(event, false)).toBe(true)
  })
})
