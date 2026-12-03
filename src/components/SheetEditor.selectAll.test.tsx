import { fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  activateWorkbookRoot,
  getIronCalcMock,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { SheetEditor } from './SheetEditor'

const ironCalcMock = getIronCalcMock()

function renderSheetEditor() {
  render(
    <SheetEditor
      content={'---\ntype: Sheet\n---\nMetric,January,February\nSubscriptions,1200,1350\nNet,1350,1550'}
      path="/vault/budget.md"
      onContentChange={vi.fn()}
    />,
  )
}

describe('SheetEditor select all (TOL-495)', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('selects the sheet data on Cmd/Ctrl+A and keeps the shortcut inside the sheet', async () => {
    renderSheetEditor()
    const { workbookRoot } = await activateWorkbookRoot()
    const windowKeyDown = vi.fn()
    window.addEventListener('keydown', windowKeyDown)

    fireEvent.keyDown(workbookRoot, { key: 'a', ctrlKey: true })
    window.removeEventListener('keydown', windowKeyDown)

    expect(ironCalcMock.state.selectedView.range).toEqual([1, 1, 3, 3])
    expect(windowKeyDown).not.toHaveBeenCalled()
  })

  it('selects the first cell of an empty sheet', async () => {
    render(<SheetEditor content={'---\ntype: Sheet\n---\n'} path="/vault/empty.md" onContentChange={vi.fn()} />)
    const { workbookRoot } = await activateWorkbookRoot()

    fireEvent.keyDown(workbookRoot, { key: 'a', metaKey: true })

    expect(ironCalcMock.state.selectedView.range).toEqual([1, 1, 1, 1])
  })
})
