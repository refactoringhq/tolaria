import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../../test/macosPlatform'
import type { ViewFile } from '../../types'
import { SidebarViewItem } from './SidebarViewItem'

const view: ViewFile = {
  filename: 'work.yml',
  definition: { name: 'Work', icon: null, color: null, sort: null, filters: { all: [] } },
}

function renderView() {
  const onSelect = vi.fn()
  render(
    <SidebarViewItem
      view={view}
      isActive={false}
      entries={[]}
      onEditView={vi.fn()}
      onSelect={onSelect}
      onUpdateViewDefinition={vi.fn()}
    />,
  )
  return { onSelect, row: screen.getByRole('button', { name: /Work/ }) }
}

describe('SidebarViewItem keys on macOS', () => {
  beforeEach(() => mockMacosPlatform())
  afterEach(() => vi.restoreAllMocks())

  it('renames with Return', () => {
    const { onSelect, row } = renderView()

    fireEvent.keyDown(row, { key: 'Enter' })

    expect(screen.getByRole('textbox')).toBeInTheDocument()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('opens the menu with Control+Return', () => {
    const { row } = renderView()

    fireEvent.keyDown(row, { key: 'Enter', ctrlKey: true })

    expect(screen.getByTestId('sidebar-view-context-menu')).toBeInTheDocument()
  })

  it('selects with Space', () => {
    const { onSelect, row } = renderView()

    fireEvent.keyDown(row, { key: ' ' })

    expect(onSelect).toHaveBeenCalledOnce()
  })
})
