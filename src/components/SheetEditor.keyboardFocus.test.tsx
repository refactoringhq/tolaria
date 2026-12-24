import {
  activateWorkbookRoot,
  focusFormulaInputForTest,
  getIronCalcMock,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SheetEditor } from './SheetEditor'

const ironCalcMock = getIronCalcMock()

describe('SheetEditor keyboard focus', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('keeps spreadsheet keyboard navigation from bubbling while the sheet is active', async () => {
    const onParentKeyDown = vi.fn()
    render(
      <div role="toolbar" onKeyDown={onParentKeyDown}>
        <SheetEditor
          content={'---\ntype: Sheet\n---\nMetric,January'}
          path="/vault/budget.md"
          onContentChange={vi.fn()}
        />
      </div>,
    )

    const { workbookRoot } = await activateWorkbookRoot()
    fireEvent.keyDown(workbookRoot, { key: 'ArrowDown', shiftKey: true })

    expect(onParentKeyDown).not.toHaveBeenCalled()
  })

  it('releases spreadsheet keyboard capture after focusing outside the sheet', async () => {
    const onParentKeyDown = vi.fn()
    render(
      <div role="toolbar" onKeyDown={onParentKeyDown}>
        <SheetEditor
          content={'---\ntype: Sheet\n---\nMetric,January'}
          path="/vault/budget.md"
          onContentChange={vi.fn()}
        />
        <input aria-label="AI prompt" />
      </div>,
    )

    await activateWorkbookRoot()
    const aiPrompt = screen.getByLabelText('AI prompt')
    act(() => {
      fireEvent.pointerDown(aiPrompt)
      aiPrompt.focus()
    })
    fireEvent.keyDown(aiPrompt, { key: 'a' })

    await waitFor(() => {
      expect(document.activeElement).toBe(aiPrompt)
    })
    expect(onParentKeyDown).toHaveBeenCalledTimes(1)
  })

  it('does not steal focus back from app panels after a sheet focus request', async () => {
    render(
      <div>
        <SheetEditor
          content={'---\ntype: Sheet\n---\nMetric,January'}
          path="/vault/budget.md"
          onContentChange={vi.fn()}
        />
        <input aria-label="Panel input" />
      </div>,
    )

    await screen.findByTestId('ironcalc-workbook')
    const editor = screen.getByTestId('sheet-editor')
    const panelInput = screen.getByLabelText('Panel input')
    act(() => {
      fireEvent.pointerDown(editor)
      panelInput.focus()
    })

    await waitFor(() => {
      expect(document.activeElement).toBe(panelInput)
    })
  })

  it('releases passive workbook focus claimed before the guard layout effect runs', async () => {
    ironCalcMock.state.focusBeforeGuardOnRender = true
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    await waitFor(() => {
      expect(document.activeElement).toBe(document.body)
    })
  })

  it('redirects passive workbook arrow navigation back to the global app handler', async () => {
    const windowKeyDown = vi.fn()
    window.addEventListener('keydown', windowKeyDown)

    try {
      render(
        <SheetEditor
          content={'---\ntype: Sheet\n---\nMetric,January'}
          path="/vault/budget.md"
          onContentChange={vi.fn()}
        />,
      )

      const workbookRoot = await screen.findByTestId('ironcalc-workbook')
      fireEvent.keyDown(workbookRoot, { code: 'ArrowDown', key: 'ArrowDown' })

      expect(windowKeyDown).toHaveBeenCalledTimes(1)
      expect(windowKeyDown.mock.calls[0]?.[0]).toMatchObject({ key: 'ArrowDown' })
    } finally {
      window.removeEventListener('keydown', windowKeyDown)
    }
  })

  it('promotes a passive sheet to grid-active focus when clicking a cell', async () => {
    const windowKeyDown = vi.fn()
    window.addEventListener('keydown', windowKeyDown)

    try {
      render(
        <div>
          <input aria-label="Note list focus" />
          <SheetEditor
            content={'---\ntype: Sheet\n---\nMetric,January'}
            path="/vault/budget.md"
            onContentChange={vi.fn()}
          />
        </div>,
      )

      const workbookRoot = await screen.findByTestId('ironcalc-workbook')
      const noteListFocus = screen.getByLabelText('Note list focus')
      const editor = screen.getByTestId('sheet-editor')

      act(() => {
        noteListFocus.focus()
      })
      act(() => {
        fireEvent.pointerDown(workbookRoot, {
          clientX: 320,
          clientY: 180,
          pageX: 320,
          pageY: 180,
        })
      })

      await waitFor(() => {
        expect(document.activeElement).toBe(workbookRoot)
        expect(editor).toHaveClass('sheet-editor--keyboard-active')
      })
      expect(ironCalcMock.state.selectedView).toEqual({
        column: 3,
        left_column: 1,
        range: [6, 3, 6, 3],
        row: 6,
        sheet: 0,
        top_row: 1,
      })

      fireEvent.keyDown(workbookRoot, { key: 'ArrowDown' })
      expect(windowKeyDown).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', windowKeyDown)
    }
  })

  it('does not steal focus from the active formula editor when clicking another cell', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    const canvas = await screen.findByTestId('mock-sheet-canvas')
    const formulaInput = screen.getByLabelText<HTMLInputElement>('Formula')
    focusFormulaInputForTest(formulaInput)

    fireEvent.pointerDown(canvas)

    await waitFor(() => {
      expect(document.activeElement).toBe(formulaInput)
    })
  })

  it('starts editing the selected cell on Enter instead of moving down', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    const { editor, workbookRoot } = await activateWorkbookRoot()
    fireEvent.keyDown(workbookRoot, { key: 'Enter' })

    expect(ironCalcMock.state.editStarts).toBe(1)
    expect(ironCalcMock.state.downMoves).toBe(0)
    expect(editor).toContainElement(document.activeElement)
  })

  it('returns from cell editing to grid focus before Escape releases the sheet', async () => {
    const windowKeyDown = vi.fn()
    window.addEventListener('keydown', windowKeyDown)

    try {
      render(
        <SheetEditor
          content={'---\ntype: Sheet\n---\nMetric,January'}
          path="/vault/budget.md"
          onContentChange={vi.fn()}
        />,
      )

      const { editor, workbookRoot } = await activateWorkbookRoot()
      const cellEditor = screen.getByLabelText<HTMLTextAreaElement>('Cell editor')

      cellEditor.focus()
      fireEvent.keyDown(cellEditor, { key: 'Escape' })

      await waitFor(() => {
        expect(document.activeElement).toBe(workbookRoot)
      })
      expect(editor).toHaveClass('sheet-editor--keyboard-active')

      fireEvent.keyDown(workbookRoot, { key: 'Escape' })

      await waitFor(() => {
        expect(document.activeElement).toBe(document.body)
      })
      expect(editor).toHaveClass('sheet-editor--passive')
      expect(windowKeyDown).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', windowKeyDown)
    }
  })

  it('clears the whole selected range on plain Delete and Backspace', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    const { workbookRoot } = await activateWorkbookRoot()
    ironCalcMock.state.selectedView = {
      column: 2,
      left_column: 1,
      range: [2, 2, 4, 3],
      row: 4,
      sheet: 0,
      top_row: 1,
    }

    fireEvent.keyDown(workbookRoot, { key: 'Delete' })
    fireEvent.keyDown(workbookRoot, { key: 'Backspace' })

    expect(ironCalcMock.state.clearContentRanges).toEqual([
      { endColumn: 3, endRow: 4, sheet: 0, startColumn: 2, startRow: 2 },
      { endColumn: 3, endRow: 4, sheet: 0, startColumn: 2, startRow: 2 },
    ])
  })
})
