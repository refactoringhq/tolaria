import {
  createClipboardData,
  deferred,
  focusFormulaInputForTest,
  getIronCalcMock,
  getNativeWorkerMock,
  makeEntry,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SheetEditor } from './SheetEditor'
import { cacheNoteContent } from '../hooks/noteContentCache'

const ironCalcMock = getIronCalcMock()
const nativeWorkerMock = getNativeWorkerMock()

describe('SheetEditor external formulas', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('evaluates external sheet cell references while preserving the wikilink formula in plain text', async () => {
    const onContentChange = vi.fn()
    const targetEntry = makeEntry({
      path: '/vault/revenue-sheet.md',
      filename: 'revenue-sheet.md',
      title: 'Revenue Sheet',
      isA: 'Sheet',
    })
    cacheNoteContent(targetEntry.path, '---\ntype: Sheet\n---\nMetric,January\nRevenue,1200', targetEntry)
    const { unmount } = render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nTotal\n=[[revenue-sheet]].B2+5'}
        entries={[targetEntry]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget', isA: 'Sheet' })}
        onContentChange={onContentChange}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    expect(ironCalcMock.state.lastModel?.getCellContent(0, 2, 1)).toBe('=[[revenue-sheet]].B2+5')
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 2, 1)).toBe('1205')

    unmount()

    expect(onContentChange).not.toHaveBeenCalled()
  })

  it('evaluates external references to CSV-like note content without requiring sheet display metadata', async () => {
    const targetEntry = makeEntry({
      path: '/vault/model-assumptions.md',
      filename: 'model-assumptions.md',
      title: 'Model Assumptions',
      isA: 'Note',
    })
    cacheNoteContent(
      targetEntry.path,
      '---\ntype: Note\n---\nMetric,Value\nSubscriber growth,0.07',
      targetEntry,
    )
    render(
      <SheetEditor
        content={'---\ntype: Note\n_display: sheet\n---\nMetric,Jul-2026\nSubscriber growth rate applied,=[[model-assumptions]].B2'}
        entries={[targetEntry]}
        path="/vault/business-plan.md"
        sourceEntry={makeEntry({ path: '/vault/business-plan.md', filename: 'business-plan.md', title: 'Business Plan', isA: 'Note' })}
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    expect(ironCalcMock.state.lastModel?.getCellContent(0, 2, 2)).toBe('=[[model-assumptions]].B2')
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 2, 2)).toBe('0.07')
  })

  it('compiles current sheet wikilink references to local formulas while preserving the source formula', async () => {
    const currentEntry = makeEntry({
      path: '/vault/current-sheet.md',
      filename: 'current-sheet.md',
      title: 'Current Sheet',
      isA: 'Sheet',
    })
    const onContentChange = vi.fn()
    const { unmount } = render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January\nRevenue,1200\nMirror,=[[current-sheet]].B2+5'}
        entries={[]}
        path={currentEntry.path}
        sourceEntry={currentEntry}
        onContentChange={onContentChange}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    expect(ironCalcMock.state.modelConstructs).toBe(1)
    expect(ironCalcMock.state.lastModel?.getRawCellContent(0, 3, 2)).toBe('=B2+5')
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 3, 2)).toBe('=[[current-sheet]].B2+5')

    unmount()

    expect(onContentChange).not.toHaveBeenCalled()
  })

  it('reuses one external workbook build for repeated references to the same sheet', async () => {
    const targetEntry = makeEntry({
      path: '/vault/revenue-sheet.md',
      filename: 'revenue-sheet.md',
      title: 'Revenue Sheet',
      isA: 'Sheet',
    })
    cacheNoteContent(
      targetEntry.path,
      '---\ntype: Sheet\n---\nMetric,January\nRevenue,1200\nExpansion,1300',
      targetEntry,
    )

    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nTotal\n=[[revenue-sheet]].B2+[[revenue-sheet]].B3'}
        entries={[targetEntry]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget', isA: 'Sheet' })}
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    expect(ironCalcMock.state.modelConstructs).toBe(2)
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 2, 1)).toBe(
      '=[[revenue-sheet]].B2+[[revenue-sheet]].B3',
    )
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 2, 1)).toBe('2500')
  })

  it('evaluates transitive external sheet references when the whole dependency chain is loaded', async () => {
    const assumptionsEntry = makeEntry({
      path: '/vault/assumptions.md',
      filename: 'assumptions.md',
      title: 'Assumptions',
      isA: 'Note',
    })
    const modelEntry = makeEntry({
      path: '/vault/model.md',
      filename: 'model.md',
      title: 'Model',
      isA: 'Note',
    })
    cacheNoteContent(
      assumptionsEntry.path,
      '---\ntype: Note\n---\nMetric,Value\nGrowth,0.12',
      assumptionsEntry,
    )
    cacheNoteContent(
      modelEntry.path,
      '---\ntype: Note\n---\nMetric,Value\nGrowth from assumptions,=[[assumptions]].B2',
      modelEntry,
    )

    render(
      <SheetEditor
        content={'---\ntype: Note\n_display: sheet\n---\nMetric,Value\nProjected growth,=[[model]].B2'}
        entries={[modelEntry, assumptionsEntry]}
        path="/vault/business-plan.md"
        sourceEntry={makeEntry({ path: '/vault/business-plan.md', filename: 'business-plan.md', title: 'Business Plan', isA: 'Note' })}
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    expect(ironCalcMock.state.lastModel?.getCellContent(0, 2, 2)).toBe('=[[model]].B2')
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 2, 2)).toBe('0.12')
  })

  it('updates transitive external references as dependency sheet contents load', async () => {
    const assumptionsEntry = makeEntry({
      path: '/vault/assumptions.md',
      filename: 'assumptions.md',
      title: 'Assumptions',
      isA: 'Note',
    })
    const modelEntry = makeEntry({
      path: '/vault/model.md',
      filename: 'model.md',
      title: 'Model',
      isA: 'Note',
    })

    render(
      <SheetEditor
        content={'---\ntype: Note\n_display: sheet\n---\nMetric,Value\nProjected growth,=[[model]].B2'}
        entries={[modelEntry, assumptionsEntry]}
        path="/vault/business-plan.md"
        sourceEntry={makeEntry({ path: '/vault/business-plan.md', filename: 'business-plan.md', title: 'Business Plan', isA: 'Note' })}
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')

    act(() => {
      cacheNoteContent(
        modelEntry.path,
        '---\ntype: Note\n---\nMetric,Value\nGrowth from assumptions,=[[assumptions]].B2',
        modelEntry,
      )
    })
    act(() => {
      cacheNoteContent(
        assumptionsEntry.path,
        '---\ntype: Note\n---\nMetric,Value\nGrowth,0.15',
        assumptionsEntry,
      )
    })

    await waitFor(() => {
      expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 2, 2)).toBe('0.15')
    })
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 2, 2)).toBe('=[[model]].B2')
  })

  it('keeps live external sheet formulas editable while evaluating them through IronCalc', async () => {
    const targetEntry = makeEntry({
      path: '/vault/revenue-sheet.md',
      filename: 'revenue-sheet.md',
      title: 'Revenue Sheet',
      isA: 'Sheet',
    })
    cacheNoteContent(targetEntry.path, '---\ntype: Sheet\n---\nMetric,January\nRevenue,1200', targetEntry)
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nTotal'}
        entries={[targetEntry]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget', isA: 'Sheet' })}
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const formulaInput = screen.getByLabelText<HTMLInputElement>('Formula')
    focusFormulaInputForTest(formulaInput)
    formulaInput.value = '=[[revenue-sheet]].B2+5'
    formulaInput.setSelectionRange(formulaInput.value.length, formulaInput.value.length)

    fireEvent.keyDown(formulaInput, { key: 'Enter' })

    expect(ironCalcMock.state.lastModel?.getCellContent(0, 1, 1)).toBe('=[[revenue-sheet]].B2+5')
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 1, 1)).toBe('1205')
  })

  it('copies external sheet formulas as formulas and shifts relative external references on paste', async () => {
    const targetEntry = makeEntry({
      path: '/vault/revenue-sheet.md',
      filename: 'revenue-sheet.md',
      title: 'Revenue Sheet',
      isA: 'Sheet',
    })
    cacheNoteContent(targetEntry.path, '---\ntype: Sheet\n---\nMetric,January\nRevenue,1200\nExpansion,1300', targetEntry)
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\n=[[revenue-sheet]].B2+5'}
        entries={[targetEntry]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget', isA: 'Sheet' })}
        onContentChange={vi.fn()}
      />,
    )

    const workbookRoot = await screen.findByTestId('ironcalc-workbook')
    const clipboardData = createClipboardData()
    fireEvent.copy(workbookRoot, { clipboardData })

    ironCalcMock.state.selectedView = {
      column: 1,
      left_column: 1,
      range: [2, 1, 2, 1],
      row: 2,
      sheet: 0,
      top_row: 1,
    }
    fireEvent.paste(workbookRoot, { clipboardData })

    await waitFor(() => {
      expect(ironCalcMock.state.lastModel?.getCellContent(0, 2, 1)).toBe('=[[revenue-sheet]].B3+5')
    })
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 2, 1)).toBe('1305')
  })

  it('keeps the initial workbook hidden while native external formula resolution is pending', async () => {
    nativeWorkerMock.canUse = true
    const targetEntry = makeEntry({
      path: '/vault/revenue-sheet.md',
      filename: 'revenue-sheet.md',
      title: 'Revenue Sheet',
      isA: 'Sheet',
    })
    cacheNoteContent(targetEntry.path, '---\ntype: Sheet\n---\nMetric,January\nRevenue,1200', targetEntry)
    const pendingResolution = deferred<Map<string, { evaluated: string; source: string }>>()
    nativeWorkerMock.resolve.mockReturnValueOnce(pendingResolution.promise)

    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\n=[[revenue-sheet]].B2'}
        entries={[targetEntry]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget', isA: 'Sheet' })}
        onContentChange={vi.fn()}
      />,
    )

    await waitFor(() => {
      expect(nativeWorkerMock.resolve).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('ironcalc-workbook')).not.toBeInTheDocument()

    await act(async () => {
      pendingResolution.resolve(new Map([
        ['A1', { evaluated: '=1200', source: '=[[revenue-sheet]].B2' }],
      ]))
    })

    await screen.findByTestId('ironcalc-workbook')
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 1, 1)).toBe('=[[revenue-sheet]].B2')
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 1, 1)).toBe('1200')
  })

  it('rebuilds external sheet formulas when a referenced sheet body is loaded', async () => {
    const targetEntry = makeEntry({
      path: '/vault/revenue-sheet.md',
      filename: 'revenue-sheet.md',
      title: 'Revenue Sheet',
      isA: 'Sheet',
    })
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nTotal\n=[[revenue-sheet]].B2'}
        entries={[targetEntry]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget', isA: 'Sheet' })}
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 2, 1)).toBe('=[[revenue-sheet]].B2')

    act(() => {
      cacheNoteContent(targetEntry.path, '---\ntype: Sheet\n---\nMetric,January\nRevenue,99', targetEntry)
    })

    await waitFor(() => {
      expect(ironCalcMock.state.lastModel?.getCellContent(0, 2, 1)).toBe('=[[revenue-sheet]].B2')
    })
    expect(ironCalcMock.state.lastModel?.getFormattedCellValue(0, 2, 1)).toBe('99')
  })
})
