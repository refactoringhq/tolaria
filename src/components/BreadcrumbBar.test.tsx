import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { BreadcrumbBar } from './BreadcrumbBar'
import { formatShortcutDisplay } from '../hooks/appCommandCatalog'
import { leaveHostedFront, openHostedFront } from '../lib/account/account.testUtils'
import {
  archivedEntry,
  baseEntry,
  defaultProps,
  expectOverflowMenuWaitsForClick,
  expectTooltip,
  openOverflowMenu,
  renderBreadcrumb,
} from './BreadcrumbBar.testUtils'

const dragRegionMouseDown = vi.fn()

vi.mock('../hooks/useDragRegion', () => ({
  useDragRegion: () => ({ onMouseDown: dragRegionMouseDown }),
}))

describe('BreadcrumbBar — drag region', () => {
  it('forwards mousedown events to the shared drag-region hook', () => {
    const { container } = render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />)
    const breadcrumbHtml = container.querySelector('.breadcrumb-bar') as HTMLElement

    breadcrumbHtml.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))

    expect(dragRegionMouseDown).toHaveBeenCalledOnce()
  })

  it('has data-tauri-drag-region on the container', () => {
    const { container } = render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />)
    const breadcrumbHtml = container.firstElementChild as HTMLElement
    expect(breadcrumbHtml.hasAttribute('data-tauri-drag-region')).toBe(true)
  })

  it('marks the center spacer as a drag region', () => {
    const { container } = render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />)
    const spacer = container.querySelector('.breadcrumb-bar__drag-spacer')
    expect(spacer).toHaveAttribute('data-tauri-drag-region')
    expect(spacer).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('BreadcrumbBar — delete', () => {
  it('waits for a completed pointer click before opening the overflow menu', async () => {
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onDelete={vi.fn()} />)

    const menu = await expectOverflowMenuWaitsForClick()

    expect(within(menu).getByRole('menuitem', { name: 'Delete this note' })).toBeInTheDocument()
  })

  it('opens from the keyboard and dismisses with Escape', async () => {
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onDelete={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: 'More note actions' })

    fireEvent.keyDown(trigger, { key: 'Enter' })
    const menu = await screen.findByRole('menu')
    fireEvent.keyDown(menu, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })
  })

  it('shows delete in the overflow menu', async () => {
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onDelete={vi.fn()} />)
    const menu = await openOverflowMenu()
    expect(within(menu).getByRole('menuitem', { name: 'Delete this note' })).toBeInTheDocument()
  })

  it('calls onDelete from the overflow menu', async () => {
    const onDelete = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onDelete={onDelete} />)
    const menu = await openOverflowMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete this note' }))
    expect(onDelete).toHaveBeenCalledOnce()
  })
})

describe('BreadcrumbBar — archive/unarchive', () => {
  it('shows archive in the overflow menu for non-archived note', async () => {
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onArchive={vi.fn()} onUnarchive={vi.fn()} />)
    const menu = await openOverflowMenu()
    expect(within(menu).getByRole('menuitem', { name: 'Archive this note' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Restore this archived note' })).not.toBeInTheDocument()
  })

  it('shows unarchive in the overflow menu for archived note', async () => {
    render(<BreadcrumbBar entry={archivedEntry} {...defaultProps} onArchive={vi.fn()} onUnarchive={vi.fn()} />)
    const menu = await openOverflowMenu()
    expect(within(menu).getByRole('menuitem', { name: 'Restore this archived note' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Archive this note' })).not.toBeInTheDocument()
  })

  it('calls onArchive from the overflow menu', async () => {
    const onArchive = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onArchive={onArchive} />)
    const menu = await openOverflowMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Archive this note' }))
    expect(onArchive).toHaveBeenCalledOnce()
  })

  it('calls onUnarchive from the overflow menu', async () => {
    const onUnarchive = vi.fn()
    render(<BreadcrumbBar entry={archivedEntry} {...defaultProps} onUnarchive={onUnarchive} />)
    const menu = await openOverflowMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Restore this archived note' }))
    expect(onUnarchive).toHaveBeenCalledOnce()
  })
})

describe('BreadcrumbBar — file actions', () => {
  afterEach(leaveHostedFront)

  it('reveals the current file from the breadcrumb toolbar', () => {
    const onRevealFile = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onRevealFile={onRevealFile} />)

    fireEvent.click(screen.getByRole('button', { name: 'Reveal in Finder' }))

    expect(onRevealFile).toHaveBeenCalledWith('/vault/note/test.md')
  })

  it('copies the current file path from the breadcrumb toolbar', () => {
    const onCopyFilePath = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onCopyFilePath={onCopyFilePath} />)

    fireEvent.click(screen.getByRole('button', { name: 'Copy file path' }))

    expect(onCopyFilePath).toHaveBeenCalledWith('/vault/note/test.md')
  })

  it('copies the current note deep link from the overflow menu', async () => {
    const onCopyDeepLink = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onCopyDeepLink={onCopyDeepLink} />)

    const menu = await openOverflowMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy note deeplink' }))

    expect(onCopyDeepLink).toHaveBeenCalledWith(baseEntry)
  })

  it("offers the note's web address instead of a deep link in a browser", async () => {
    openHostedFront('/')
    const onCopyDeepLink = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onCopyDeepLink={onCopyDeepLink} />)

    const menu = await openOverflowMenu()
    expect(within(menu).queryByRole('menuitem', { name: 'Copy note deeplink' })).not.toBeInTheDocument()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy link' }))

    expect(onCopyDeepLink).toHaveBeenCalledWith(baseEntry)
  })

  it('copies the current note git URL from the overflow menu when available', async () => {
    const onCopyGitUrl = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onCopyGitUrl={onCopyGitUrl} />)

    const menu = await openOverflowMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy git URL' }))

    expect(onCopyGitUrl).toHaveBeenCalledWith(baseEntry)
  })

  it('does not show the note git URL action without a remote-backed handler', async () => {
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />)

    const menu = await openOverflowMenu()

    expect(within(menu).queryByRole('menuitem', { name: 'Copy git URL' })).not.toBeInTheDocument()
  })

  it('exports the current note as PDF from the overflow menu', async () => {
    const onExportPdf = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onExportPdf={onExportPdf} />)

    const menu = await openOverflowMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Export note as PDF' }))

    expect(onExportPdf).toHaveBeenCalledOnce()
  })
})

describe('BreadcrumbBar — standalone HTML actions', () => {
  it('keeps applicable file actions and hides Markdown-only actions', async () => {
    renderBreadcrumb({
      path: '/vault/reports/status.html',
      filename: 'status.html',
      title: 'status.html',
      fileKind: 'text',
    }, {
      noteWidth: 'normal',
      onArchive: vi.fn(),
      onCopyFilePath: vi.fn(),
      onDelete: vi.fn(),
      onEnterNeighborhood: vi.fn(),
      onExportPdf: vi.fn(),
      onRevealFile: vi.fn(),
      onToggleFavorite: vi.fn(),
      onToggleNoteWidth: vi.fn(),
      onToggleOrganized: vi.fn(),
      onToggleRaw: vi.fn(),
      onToggleTableOfContents: vi.fn(),
    })

    expect(screen.getByRole('button', { name: 'Open the raw editor' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reveal in Finder' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy file path' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add to favorites' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Set note as organized' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: "Open note's neighborhood" })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Switch to wide note width' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open table of contents' })).not.toBeInTheDocument()

    const menu = await openOverflowMenu()
    expect(within(menu).getByRole('menuitem', { name: 'Export note as PDF' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Delete this note' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Archive this note' })).not.toBeInTheDocument()
  })
})

describe('BreadcrumbBar — organized shortcut hint', () => {
  it('shows Cmd+E on the organized toggle tooltip', async () => {
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onToggleOrganized={vi.fn()} />)
    await expectTooltip(
      screen.getByRole('button', { name: 'Set note as organized' }),
      'Set note as organized',
      formatShortcutDisplay({ display: '⌘E' }),
    )
  })

  it('hides the organized toggle when the workflow is disabled', () => {
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />)
    expect(screen.queryByRole('button', { name: 'Set note as organized' })).not.toBeInTheDocument()
  })
})

describe('BreadcrumbBar — neighborhood action', () => {
  it("opens the current note's neighborhood from the map button", () => {
    const onEnterNeighborhood = vi.fn()
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onEnterNeighborhood={onEnterNeighborhood} />)

    fireEvent.click(screen.getByRole('button', { name: "Open note's neighborhood" }))

    expect(onEnterNeighborhood).toHaveBeenCalledWith(baseEntry)
  })

  it('uses the requested neighborhood tooltip copy', async () => {
    render(<BreadcrumbBar entry={baseEntry} {...defaultProps} onEnterNeighborhood={vi.fn()} />)

    await expectTooltip(screen.getByRole('button', { name: "Open note's neighborhood" }), "Open note's neighborhood")
  })
})
