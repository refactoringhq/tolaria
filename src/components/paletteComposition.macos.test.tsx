import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import { makeEntry } from '../test-utils/noteListTestUtils'
import { CommandPalette } from './CommandPalette'
import { QuickOpenPalette } from './QuickOpenPalette'

const IME_KEY_CODE = 229

describe('palettes while an input method is open on macOS', () => {
  beforeEach(() => mockMacosPlatform())
  afterEach(() => vi.restoreAllMocks())

  it('does not run a command when Return confirms the composition', () => {
    const execute = vi.fn()
    const command = { id: 'go', label: 'Go', group: 'View' as const, enabled: true, execute }
    render(<CommandPalette open commands={[command]} onClose={vi.fn()} />)
    const input = screen.getByPlaceholderText('Type a command...')

    fireEvent.keyDown(input, { key: 'Enter', keyCode: IME_KEY_CODE })
    expect(execute).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(execute).toHaveBeenCalledOnce()
  })

  it('does not open a note when Return confirms the composition', () => {
    const onSelect = vi.fn()
    render(<QuickOpenPalette open entries={[makeEntry()]} onSelect={onSelect} onClose={vi.fn()} />)
    const input = screen.getByPlaceholderText('Search notes...')

    fireEvent.keyDown(input, { key: 'Enter', keyCode: IME_KEY_CODE })
    expect(onSelect).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledOnce()
  })
})
