import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeEntry } from '../../test-utils/noteListTestUtils'
import type { ViewFile } from '../../types'
import { filterEntriesForViewFile } from '../../utils/noteListHelpers'
import { SidebarViewItem } from './SidebarViewItem'

const projectsBase: ViewFile = {
  filename: 'projects.base',
  source: 'base',
  warnings: [],
  definition: {
    name: 'projects',
    icon: null,
    color: null,
    sort: 'modified:desc',
    filters: { all: [{ field: 'tags', op: 'any_of', value: ['project'] }] },
  },
}

const brokenBase: ViewFile = {
  ...projectsBase,
  filename: 'broken.base',
  warnings: [{ kind: 'unsupported_filter', expression: 'file.inFolder("Projects")' }],
  definition: { ...projectsBase.definition, name: 'broken', filters: { all: [{ any: [] }] } },
}

const entries = [
  makeEntry({ path: '/vault/a.md', filename: 'a.md', title: 'Alpha', properties: { tags: ['project', 'active'] } }),
  makeEntry({ path: '/vault/b.md', filename: 'b.md', title: 'Beta', properties: { tags: 'project' } }),
  makeEntry({ path: '/vault/c.md', filename: 'c.md', title: 'Gamma', properties: { tags: ['writing'] } }),
  makeEntry({ path: '/vault/d.md', filename: 'd.md', title: 'Delta' }),
]

function renderView(view: ViewFile) {
  const handlers = {
    onDeleteView: vi.fn(),
    onEditView: vi.fn(),
    onPinView: vi.fn(),
    onSelect: vi.fn(),
    onUpdateViewDefinition: vi.fn(),
  }
  render(<SidebarViewItem view={view} isActive={false} entries={entries} {...handlers} />)
  return handlers
}

describe('SidebarViewItem with Obsidian .base Views', () => {
  it('lists exactly the notes tagged project', () => {
    expect(filterEntriesForViewFile(entries, projectsBase).map((entry) => entry.title)).toEqual(['Alpha', 'Beta'])
    renderView(projectsBase)
    expect(screen.getByTestId('view-count-chip')).toHaveTextContent('2')
    expect(screen.queryByTestId('view-warning')).not.toBeInTheDocument()
  })

  it('offers no edit, rename, customize or delete for a read-only .base View', () => {
    const handlers = renderView(projectsBase)
    const row = screen.getByRole('button', { name: /projects/ })

    fireEvent.doubleClick(row)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    fireEvent.contextMenu(row)

    const menu = screen.getByTestId('sidebar-view-context-menu')
    expect(menu).toHaveTextContent('Pin')
    expect(menu).not.toHaveTextContent('Edit')
    expect(menu).not.toHaveTextContent('Delete')
    expect(menu).not.toHaveTextContent('Customize')
    expect(handlers.onUpdateViewDefinition).not.toHaveBeenCalled()
  })

  it('shows a warning on a View whose filter Tolaria cannot evaluate', () => {
    renderView(brokenBase)

    const warning = screen.getByTestId('view-warning')
    expect(warning).toHaveAttribute('aria-label', expect.stringContaining('file.inFolder("Projects")'))
    expect(filterEntriesForViewFile(entries, brokenBase)).toEqual([])
  })
})
