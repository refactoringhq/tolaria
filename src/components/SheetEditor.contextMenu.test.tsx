import {
  getIronCalcMock,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SheetEditor } from './SheetEditor'

const ironCalcMock = getIronCalcMock()

describe('SheetEditor context menu', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('applies common formatting through the sheet context menu', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const editor = screen.getByTestId('sheet-editor')
    fireEvent.contextMenu(editor, { clientX: 32, clientY: 48 })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Percentage' }))

    expect(ironCalcMock.state.lastModel?.styleUpdates.at(-1)).toEqual({
      range: { column: 1, height: 1, row: 1, sheet: 0, width: 1 },
      stylePath: 'num_fmt',
      value: '0.00%',
    })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('keeps a multi-cell range selected when opening the sheet context menu with right-click', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January\nRevenue,1200\nExpansion,1300'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    const workbookRoot = await screen.findByTestId('ironcalc-workbook')
    ironCalcMock.state.selectedView = {
      column: 2,
      left_column: 1,
      range: [2, 2, 4, 3],
      row: 2,
      sheet: 0,
      top_row: 1,
    }

    fireEvent.pointerDown(workbookRoot, { button: 2, buttons: 2 })
    fireEvent.contextMenu(workbookRoot, { clientX: 32, clientY: 48 })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Percentage' }))

    expect(ironCalcMock.state.lastPointer).toBeNull()
    expect(ironCalcMock.state.lastModel?.styleUpdates.at(-1)).toEqual({
      range: { column: 2, height: 3, row: 2, sheet: 0, width: 2 },
      stylePath: 'num_fmt',
      value: '0.00%',
    })
  })

  it('applies row, column, freeze, and wrap actions through the sheet context menu', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January\nRevenue,1200\nExpansion,1300'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    const workbookRoot = await screen.findByTestId('ironcalc-workbook')
    ironCalcMock.state.selectedView = {
      column: 2,
      left_column: 1,
      range: [3, 2, 3, 2],
      row: 3,
      sheet: 0,
      top_row: 1,
    }

    const openMenu = async () => {
      fireEvent.contextMenu(workbookRoot, { clientX: 32, clientY: 48 })
      return screen.findByRole('menu')
    }

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Insert 1 row below' }))
    expect(ironCalcMock.state.insertedRows).toEqual([{ row: 4, sheet: 0 }])
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Insert 1 column left' }))
    expect(ironCalcMock.state.insertedColumns).toEqual([{ column: 2, sheet: 0 }])

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Freeze up to row 3' }))
    expect(ironCalcMock.state.lastModel?.getFrozenRowsCount()).toBe(3)

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Freeze up to column B' }))
    expect(ironCalcMock.state.lastModel?.getFrozenColumnsCount()).toBe(2)

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Wrap text' }))
    expect(ironCalcMock.state.lastModel?.styleUpdates.at(-1)).toEqual({
      range: { column: 2, height: 1, row: 3, sheet: 0, width: 1 },
      stylePath: 'alignment.wrap_text',
      value: 'true',
    })

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete row 3' }))
    expect(ironCalcMock.state.deletedRows).toEqual([{ row: 3, sheet: 0 }])

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete column B' }))
    expect(ironCalcMock.state.deletedColumns).toEqual([{ column: 2, sheet: 0 }])
  })
})
