import {
  getIronCalcMock,
  makeEntry,
  markWorkbookDirtyForTest,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SheetEditor } from './SheetEditor'

const ironCalcMock = getIronCalcMock()

describe('SheetEditor wikilink cells', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('styles loaded wikilink cells without serializing default wikilink styling metadata', async () => {
    const onContentChange = vi.fn()
    const { unmount } = render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\n[[project-alpha]],January'}
        path="/vault/budget.md"
        onContentChange={onContentChange}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    expect(ironCalcMock.state.lastModel?.styleUpdates).toEqual(expect.arrayContaining([
      expect.objectContaining({ stylePath: 'font.color', value: '#155dff' }),
      expect.objectContaining({ stylePath: 'font.u', value: 'true' }),
    ]))

    unmount()

    expect(onContentChange).not.toHaveBeenCalled()
  })

  it('renders wikilink cells as note titles while preserving raw cell content', async () => {
    const entry = makeEntry({
      icon: '📈',
      path: '/vault/project-alpha.md',
      filename: 'project-alpha.md',
      title: 'Project Alpha',
    })

    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\n[[project-alpha]],January'}
        entries={[entry]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget' })}
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    expect(ironCalcMock.state.lastModel?.getCellContent(0, 1, 1)).toBe('[[project-alpha]]')
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 1, 1)).toBe('📈 Project Alpha')
  })

  it('opens a wikilink target on command-click without changing raw cell content', async () => {
    const onNavigateWikilink = vi.fn()
    const onContentChange = vi.fn()
    const { unmount } = render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\n[[project-alpha]],January'}
        entries={[
          makeEntry({ path: '/vault/project-alpha.md', filename: 'project-alpha.md', title: 'Project Alpha' }),
        ]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget' })}
        onContentChange={onContentChange}
        onNavigateWikilink={onNavigateWikilink}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    ironCalcMock.state.lastModel?.setUserInput(0, 1, 2, 'Updated January')
    markWorkbookDirtyForTest()
    const canvas = screen.getByTestId('mock-sheet-canvas')
    canvas.getBoundingClientRect = vi.fn(() => ({
      bottom: 500,
      height: 500,
      left: 0,
      right: 500,
      top: 0,
      width: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }))

    fireEvent.pointerDown(canvas, { button: 0, buttons: 1, clientX: 40, clientY: 40, metaKey: true })

    expect(onContentChange).toHaveBeenCalledWith(
      '/vault/budget.md',
      '---\ntype: Sheet\n---\n[[project-alpha]],Updated January',
    )
    expect(onContentChange.mock.invocationCallOrder[0]).toBeLessThan(onNavigateWikilink.mock.invocationCallOrder[0])
    expect(onNavigateWikilink).toHaveBeenCalledWith('project-alpha')
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 1, 1)).toBe('[[project-alpha]]')
    unmount()
  })
})
