import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ViewContextMenu, ViewCustomizePanel } from './SidebarViewActions'
import { ContextMenuOverlay } from './SidebarSections'
import { FolderContextMenu } from '../folder-tree/FolderContextMenu'

describe('Sidebar context menus render in portals', () => {
  it('ViewContextMenu renders in document.body portal', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    render(
      <div data-testid="sidebar-container">
        <ViewContextMenu
          pos={{ x: 100, y: 100 }}
          canCustomize
          canDelete
          canEdit
          canPin
          locale="en"
          innerRef={createRef<HTMLDivElement>()}
          onCustomize={vi.fn()}
          onDelete={vi.fn()}
          onEdit={vi.fn()}
          onPin={vi.fn()}
        />
      </div>,
      { container },
    )

    const menu = screen.getByTestId('sidebar-view-context-menu')
    const sidebarContainer = screen.getByTestId('sidebar-container')

    expect(sidebarContainer.contains(menu)).toBe(false)
    expect(document.body.contains(menu)).toBe(true)

    document.body.removeChild(container)
  })

  it('ViewCustomizePanel renders in document.body portal', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    const { container: renderContainer } = render(
      <div data-testid="sidebar-container">
        <ViewCustomizePanel
          pos={{ x: 100, y: 100 }}
          view={{
            filename: 'test.view.json',
            definition: { name: 'Test', icon: null, color: null, query: { type: 'notes', filters: [] } },
          }}
          locale="en"
          innerRef={createRef<HTMLDivElement>()}
          onClose={vi.fn()}
          onUpdateViewDefinition={vi.fn()}
        />
      </div>,
      { container },
    )

    const sidebarContainer = screen.getByTestId('sidebar-container')
    const customizePanels = document.body.querySelectorAll('.fixed.z-50')
    const customizePanel = Array.from(customizePanels).find(el => !renderContainer.contains(el))

    expect(customizePanel).toBeTruthy()
    if (customizePanel) {
      expect(sidebarContainer.contains(customizePanel)).toBe(false)
      expect(document.body.contains(customizePanel)).toBe(true)
    }

    document.body.removeChild(container)
  })

  it('ContextMenuOverlay (type menu) renders in document.body portal', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    render(
      <div data-testid="sidebar-container">
        <ContextMenuOverlay
          pos={{ x: 100, y: 100 }}
          type="Projects"
          innerRef={createRef<HTMLDivElement>()}
          onOpenCustomize={vi.fn()}
          onStartRename={vi.fn()}
          onDelete={vi.fn()}
          locale="en"
        />
      </div>,
      { container },
    )

    const menu = screen.getByTestId('sidebar-type-context-menu')
    const sidebarContainer = screen.getByTestId('sidebar-container')

    expect(sidebarContainer.contains(menu)).toBe(false)
    expect(document.body.contains(menu)).toBe(true)

    document.body.removeChild(container)
  })

  it('FolderContextMenu renders in document.body portal', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    render(
      <div data-testid="sidebar-container">
        <FolderContextMenu
          menu={{ path: 'test', canRenameDelete: true, x: 100, y: 100 }}
          menuRef={createRef<HTMLDivElement>()}
          onCopyPath={vi.fn()}
          onDelete={vi.fn()}
          onRename={vi.fn()}
          onReveal={vi.fn()}
        />
      </div>,
      { container },
    )

    const menu = screen.getByTestId('folder-context-menu')
    const sidebarContainer = screen.getByTestId('sidebar-container')

    expect(sidebarContainer.contains(menu)).toBe(false)
    expect(document.body.contains(menu)).toBe(true)

    document.body.removeChild(container)
  })
})
