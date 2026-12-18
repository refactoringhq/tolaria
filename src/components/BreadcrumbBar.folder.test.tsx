import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BreadcrumbBar } from './BreadcrumbBar'
import { makeEntry } from './SingleEditorView.testUtils'

vi.mock('../hooks/useDragRegion', () => ({
  useDragRegion: () => ({ onMouseDown: vi.fn() }),
}))

describe('BreadcrumbBar folder path', () => {
  it('shows the folder of the open note between its type and its filename', () => {
    const entry = makeEntry({ path: '/vault/Projects/2026/plan.md', filename: 'plan.md', title: 'plan', isA: 'Note' })
    render(
      <BreadcrumbBar
        entry={entry}
        vaultPath="/vault"
        wordCount={0}
        showDiffToggle={false}
        diffMode={false}
        diffLoading={false}
        onToggleDiff={vi.fn()}
      />,
    )

    expect(screen.getByTestId('breadcrumb-folder-path').closest('.breadcrumb-bar__title-content'))
      .toHaveTextContent('Note›Projects / 2026›plan')
  })
})
