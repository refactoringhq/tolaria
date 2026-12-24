import {
  focusFormulaInputForTest,
  getIronCalcMock,
  makeEntry,
  openFormulaAutocomplete,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SheetEditor } from './SheetEditor'

const ironCalcMock = getIronCalcMock()

describe('SheetEditor', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('applies formula suggestions from the inline autocomplete', async () => {
    const formulaInput = await openFormulaAutocomplete()
    fireEvent.keyDown(formulaInput, { key: 'Enter' })

    expect(formulaInput.value).toBe('=SUM(')
  })

  it('opens note autocomplete from a sheet cell wikilink trigger and inserts the selected wikilink', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        entries={[
          makeEntry({ path: '/vault/project-alpha.md', filename: 'project-alpha.md', title: 'Project Alpha' }),
          makeEntry({ path: '/vault/project-beta.md', filename: 'project-beta.md', title: 'Project Beta' }),
        ]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget' })}
        vaultPath="/vault"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const formulaInput = screen.getByLabelText<HTMLInputElement>('Formula')
    focusFormulaInputForTest(formulaInput)

    formulaInput.value = '[['
    formulaInput.setSelectionRange(2, 2)
    fireEvent.input(formulaInput)

    expect(await screen.findByTestId('sheet-wikilink-autocomplete')).toBeInTheDocument()
    expect(screen.getByText('Project Alpha')).toBeInTheDocument()

    formulaInput.value = '[[Pro'
    formulaInput.setSelectionRange(5, 5)
    fireEvent.input(formulaInput)
    fireEvent.keyDown(formulaInput, { key: 'Enter' })

    expect(formulaInput.value).toBe('[[project-alpha]]')
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 1, 1)).toBe('[[project-alpha]]')
    expect(ironCalcMock.state.lastModel?.styleUpdates).toEqual(expect.arrayContaining([
      expect.objectContaining({ stylePath: 'font.color', value: '#155dff' }),
      expect.objectContaining({ stylePath: 'font.u', value: 'true' }),
    ]))
    expect(screen.queryByTestId('sheet-wikilink-autocomplete')).not.toBeInTheDocument()
  })

  it('keeps the keyboard-selected wikilink suggestion after keyup refreshes the autocomplete', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        entries={[
          makeEntry({ path: '/vault/project-alpha.md', filename: 'project-alpha.md', title: 'Project Alpha' }),
          makeEntry({ path: '/vault/project-beta.md', filename: 'project-beta.md', title: 'Project Beta' }),
        ]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget' })}
        vaultPath="/vault"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const formulaInput = screen.getByLabelText<HTMLInputElement>('Formula')
    focusFormulaInputForTest(formulaInput)
    formulaInput.value = '[[Pro'
    formulaInput.setSelectionRange(5, 5)
    fireEvent.input(formulaInput)

    expect(await screen.findByTestId('sheet-wikilink-autocomplete')).toBeInTheDocument()
    fireEvent.keyDown(formulaInput, { key: 'ArrowDown' })
    fireEvent.keyUp(formulaInput, { key: 'ArrowDown' })
    fireEvent.keyDown(formulaInput, { key: 'Enter' })

    expect(formulaInput.value).toBe('[[project-beta]]')
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 1, 1)).toBe('[[project-beta]]')
  })

  it('inserts a clicked sheet wikilink autocomplete suggestion into the selected cell', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        entries={[
          makeEntry({ path: '/vault/sheet-prototype.md', filename: 'sheet-prototype.md', title: 'Sheet Prototype', isA: 'Sheet' }),
          makeEntry({ path: '/vault/sheet.md', filename: 'sheet.md', title: 'Sheet', isA: 'Type' }),
        ]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget', isA: 'Sheet' })}
        vaultPath="/vault"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const formulaInput = screen.getByLabelText<HTMLInputElement>('Formula')
    focusFormulaInputForTest(formulaInput)
    formulaInput.value = '[[Shee'
    formulaInput.setSelectionRange(7, 7)
    fireEvent.input(formulaInput)

    expect(await screen.findByTestId('sheet-wikilink-autocomplete')).toBeInTheDocument()
    const suggestionButton = screen.getByText('Sheet Prototype').closest('button')
    expect(suggestionButton).not.toBeNull()
    if (!suggestionButton) return
    fireEvent.pointerDown(suggestionButton)

    expect(formulaInput.value).toBe('[[sheet-prototype]]')
    expect(ironCalcMock.state.lastModel?.getCellContent(0, 1, 1)).toBe('[[sheet-prototype]]')
    expect(screen.queryByTestId('sheet-wikilink-autocomplete')).not.toBeInTheDocument()
  })

  it('opens note autocomplete from a formula wikilink trigger without styling the formula cell', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        entries={[
          makeEntry({
            path: '/vault/revenue-sheet.md',
            filename: 'revenue-sheet.md',
            title: 'Revenue Sheet',
            isA: 'Sheet',
          }),
        ]}
        path="/vault/budget.md"
        sourceEntry={makeEntry({ path: '/vault/budget.md', filename: 'budget.md', title: 'Budget' })}
        vaultPath="/vault"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const formulaInput = screen.getByLabelText<HTMLInputElement>('Formula')
    focusFormulaInputForTest(formulaInput)

    formulaInput.value = '=[['
    formulaInput.setSelectionRange(3, 3)
    fireEvent.input(formulaInput)

    expect(await screen.findByTestId('sheet-wikilink-autocomplete')).toBeInTheDocument()
    expect(screen.getByText('Revenue Sheet')).toBeInTheDocument()

    formulaInput.value = '=[[Rev'
    formulaInput.setSelectionRange(6, 6)
    fireEvent.input(formulaInput)
    fireEvent.keyDown(formulaInput, { key: 'Enter' })

    expect(formulaInput.value).toBe('=[[revenue-sheet]]')
    expect(ironCalcMock.state.lastModel?.styleUpdates).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ stylePath: 'font.color', value: '#155dff' }),
    ]))
  })

  it('does not open sheet wikilink autocomplete inside a quoted formula string', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        entries={[makeEntry({ title: 'Project Alpha' })]}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const formulaInput = screen.getByLabelText<HTMLInputElement>('Formula')
    focusFormulaInputForTest(formulaInput)

    formulaInput.value = '=CONCAT("[[Pr")'
    formulaInput.setSelectionRange(formulaInput.value.length, formulaInput.value.length)
    fireEvent.input(formulaInput)

    expect(screen.queryByTestId('sheet-wikilink-autocomplete')).not.toBeInTheDocument()
  })


  it('keeps the workbook mounted and focused when formula autocomplete appears', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const formulaInput = screen.getByLabelText<HTMLInputElement>('Formula')
    const rendersBeforeAutocomplete = ironCalcMock.state.workbookRenders
    focusFormulaInputForTest(formulaInput)

    formulaInput.value = '=su'
    formulaInput.setSelectionRange(3, 3)
    fireEvent.input(formulaInput)

    await waitFor(() => {
      expect(document.querySelector('.sheet-formula-autocomplete')).not.toBeNull()
    })
    expect(ironCalcMock.state.workbookRenders).toBe(rendersBeforeAutocomplete)
    expect(document.activeElement).toBe(formulaInput)
  })

  it('keeps the keyboard-selected formula suggestion after keyup refreshes the autocomplete', async () => {
    const formulaInput = await openFormulaAutocomplete('=SU')
    fireEvent.keyDown(formulaInput, { key: 'ArrowDown' })
    fireEvent.keyUp(formulaInput, { key: 'ArrowDown' })
    fireEvent.keyDown(formulaInput, { key: 'Enter' })

    expect(formulaInput.value).toBe('=SUMIF(')
  })
})
