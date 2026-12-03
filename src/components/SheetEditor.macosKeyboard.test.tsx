import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import {
  activateWorkbookRoot,
  getIronCalcMock,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { SheetEditor } from './SheetEditor'

const ironCalcMock = getIronCalcMock()

async function renderActiveSheet(body = 'Metric,January') {
  render(
    <SheetEditor
      content={`---\ntype: Sheet\n---\n${body}`}
      path="/vault/budget.md"
      onContentChange={vi.fn()}
    />,
  )
  return (await activateWorkbookRoot()).workbookRoot
}

describe('SheetEditor keyboard on macOS', () => {
  beforeEach(() => mockMacosPlatform())

  afterEach(() => {
    resetSheetEditorTestState()
    vi.restoreAllMocks()
  })

  it('redoes with Cmd+Shift+Z', async () => {
    const workbookRoot = await renderActiveSheet()

    fireEvent.keyDown(workbookRoot, { key: 'z', metaKey: true, shiftKey: true })

    expect(ironCalcMock.state.redos).toBe(1)
  })

  it('stops at the edge of the data with Cmd+arrow', async () => {
    const workbookRoot = await renderActiveSheet('a,b\nc,d\ne,f')

    fireEvent.keyDown(workbookRoot, { key: 'ArrowDown', metaKey: true })
    expect(ironCalcMock.state.selectedView).toMatchObject({ column: 1, row: 3 })

    fireEvent.keyDown(workbookRoot, { key: 'ArrowRight', metaKey: true })
    expect(ironCalcMock.state.selectedView).toMatchObject({ column: 2, row: 3 })
  })

  it('extends the selection to the edge of the data with Cmd+Shift+arrow', async () => {
    const workbookRoot = await renderActiveSheet('a,b\nc,d\ne,f')

    fireEvent.keyDown(workbookRoot, { key: 'ArrowDown', metaKey: true, shiftKey: true })
    fireEvent.keyDown(workbookRoot, { key: 'ArrowRight', metaKey: true, shiftKey: true })

    expect(ironCalcMock.state.selectedView).toMatchObject({ column: 1, range: [1, 1, 3, 2], row: 1 })
  })
})
