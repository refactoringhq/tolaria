import { describe, expect, it } from 'vitest'
import {
  autoFitSheetColumns,
  isAutoFittedSheetColumnWidth,
  SHEET_AUTO_FIT_MAX_WIDTH,
  SHEET_AUTO_FIT_MIN_WIDTH,
  SHEET_AUTO_FIT_PADDING,
  type SheetAutoFitModel,
} from './sheetColumnAutoFit'
import { emptySheetMetadata } from './sheetMetadata'
import { extractSheetMetadata } from './sheetWorkbookMetadataExtract'
import {
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_SERIALIZATION_SCAN_COLUMNS,
  DEFAULT_SERIALIZATION_SCAN_ROWS,
} from './sheetWorkbookShared'

type SheetIndex = number
type RowIndex = number
type ColumnIndex = number
type Pixels = number

interface FakeCellStyle {
  font: { b?: boolean; i?: boolean; sz?: number }
}

class FakeSheetModel {
  readonly widths = new Map<ColumnIndex, Pixels>()
  readonly cells = new Map<string, string>()
  readonly styles = new Map<string, FakeCellStyle>()

  setCell(row: RowIndex, column: ColumnIndex, value: string, style?: FakeCellStyle) {
    this.cells.set(`${row}:${column}`, value)
    if (style) this.styles.set(`${row}:${column}`, style)
  }

  getRowsWithData(_sheet: SheetIndex, column: ColumnIndex): Int32Array {
    const rows = Array.from(this.cells.keys())
      .map((key) => key.split(':').map(Number))
      .filter(([, cellColumn]) => cellColumn === column)
      .map(([row]) => row)
    return Int32Array.from(rows)
  }

  getFormattedCellValue(_sheet: SheetIndex, row: RowIndex, column: ColumnIndex): string {
    return this.cells.get(`${row}:${column}`) ?? ''
  }

  getCellStyle(_sheet: SheetIndex, row: RowIndex, column: ColumnIndex): FakeCellStyle {
    return this.styles.get(`${row}:${column}`) ?? { font: { sz: 13 } }
  }

  getColumnWidth(_sheet: SheetIndex, column: ColumnIndex): Pixels {
    return this.widths.get(column) ?? DEFAULT_COLUMN_WIDTH
  }

  setColumnsWidth(_sheet: SheetIndex, start: ColumnIndex, end: ColumnIndex, width: Pixels): void {
    for (let column = start; column <= end; column += 1) this.widths.set(column, width)
  }

  getShowGridLines(): boolean { return true }
  getFrozenRowsCount(): number { return 0 }
  getFrozenColumnsCount(): number { return 0 }
  getRowHeight(): number { return 28 }
  getSelectedView() { return { sheet: 1, range: [1, 1, 1, 1] } }

  asModel(): SheetAutoFitModel {
    return this as unknown as SheetAutoFitModel
  }
}

const fonts: string[] = []
function measureByLength(text: string, font: string): Pixels {
  fonts.push(font)
  return text.length * 7
}

describe('autoFitSheetColumns', () => {
  it('widens a column to its longest cell, header included', () => {
    const model = new FakeSheetModel()
    const header = 'Reported WIP (units) Note / exception'
    model.setCell(1, 2, header)
    model.setCell(2, 2, '42')

    autoFitSheetColumns(model.asModel(), measureByLength)

    expect(model.getColumnWidth(0, 2)).toBe(header.length * 7 + SHEET_AUTO_FIT_PADDING)
  })

  it('narrows a column of short values to the content plus the cell padding', () => {
    const model = new FakeSheetModel()
    model.setCell(1, 1, 'Stage')
    model.setCell(2, 1, 'Cut')

    autoFitSheetColumns(model.asModel(), measureByLength)

    expect(model.getColumnWidth(0, 1)).toBe(Math.max(SHEET_AUTO_FIT_MIN_WIDTH, 5 * 7 + SHEET_AUTO_FIT_PADDING))
    expect(model.getColumnWidth(0, 1)).toBeLessThan(DEFAULT_COLUMN_WIDTH)
  })

  it('keeps a width the user saved and leaves empty columns alone', () => {
    const model = new FakeSheetModel()
    model.setCell(1, 1, 'A much longer header than the saved width')
    model.setCell(1, 3, 'Next')
    model.widths.set(1, 90)

    autoFitSheetColumns(model.asModel(), measureByLength)

    expect(model.getColumnWidth(0, 1)).toBe(90)
    expect(model.widths.has(2)).toBe(false)
    expect(isAutoFittedSheetColumnWidth(model.asModel(), 1, 90)).toBe(false)
  })

  it('caps very long cells and measures each line of multi-line cells', () => {
    const model = new FakeSheetModel()
    model.setCell(1, 1, 'x'.repeat(500))
    model.setCell(1, 2, 'short\na somewhat longer line')

    autoFitSheetColumns(model.asModel(), measureByLength)

    expect(model.getColumnWidth(0, 1)).toBe(SHEET_AUTO_FIT_MAX_WIDTH)
    expect(model.getColumnWidth(0, 2)).toBe('a somewhat longer line'.length * 7 + SHEET_AUTO_FIT_PADDING)
  })

  it('measures with the cell font size and weight', () => {
    const model = new FakeSheetModel()
    model.setCell(1, 1, 'Total', { font: { b: true, i: true, sz: 18 } })
    fonts.length = 0

    autoFitSheetColumns(model.asModel(), measureByLength)

    expect(fonts[0]).toMatch(/^italic bold 18px /)
  })

  it('remembers fitted widths so they are not saved as user widths', () => {
    const model = new FakeSheetModel()
    model.setCell(1, 1, 'Stage')

    autoFitSheetColumns(model.asModel(), measureByLength)
    const fitted = model.getColumnWidth(0, 1)

    expect(isAutoFittedSheetColumnWidth(model.asModel(), 1, fitted)).toBe(true)
    expect(isAutoFittedSheetColumnWidth(model.asModel(), 1, fitted + 20)).toBe(false)
    expect(isAutoFittedSheetColumnWidth(new FakeSheetModel().asModel(), 1, fitted)).toBe(false)
  })

  it('only measures columns and rows inside the serialization scan limits', () => {
    const model = new FakeSheetModel()
    const lastColumn = DEFAULT_SERIALIZATION_SCAN_COLUMNS
    model.setCell(1, lastColumn, 'Edge column')
    model.setCell(1, lastColumn + 1, 'Past the edge')
    model.setCell(1, 1, 'Stage')
    model.setCell(DEFAULT_SERIALIZATION_SCAN_ROWS, 1, 'Last scanned')
    model.setCell(DEFAULT_SERIALIZATION_SCAN_ROWS + 1, 1, 'A row past the scan limit that is much longer')

    autoFitSheetColumns(model.asModel(), measureByLength)

    expect(model.getColumnWidth(0, lastColumn)).toBe('Edge column'.length * 7 + SHEET_AUTO_FIT_PADDING)
    expect(model.widths.has(lastColumn + 1)).toBe(false)
    expect(model.getColumnWidth(0, 1)).toBe('Last scanned'.length * 7 + SHEET_AUTO_FIT_PADDING)
  })

  it('does nothing when text cannot be measured', () => {
    const model = new FakeSheetModel()
    model.setCell(1, 1, 'Stage')

    autoFitSheetColumns(model.asModel(), null)

    expect(model.widths.size).toBe(0)
  })
})

describe('saving an auto-fitted sheet', () => {
  function extractedColumns(model: FakeSheetModel) {
    const usedArea = { cells: [], columnCount: 3, rowCount: 2 }
    const metadataModel = model as unknown as Parameters<typeof extractSheetMetadata>[0]
    return extractSheetMetadata(metadataModel, emptySheetMetadata(), usedArea).columns
  }

  it('does not write fitted widths into the note', () => {
    const model = new FakeSheetModel()
    model.setCell(1, 1, 'Stage')
    model.setCell(1, 2, 'Reported WIP (units) Note / exception')

    autoFitSheetColumns(model.asModel(), measureByLength)

    expect(extractedColumns(model)).toEqual({})
  })

  it('writes a width the user changed after the fit, and keeps saved widths', () => {
    const model = new FakeSheetModel()
    model.setCell(1, 1, 'Stage')
    model.setCell(1, 2, 'Value')
    model.widths.set(3, 200)

    autoFitSheetColumns(model.asModel(), measureByLength)
    model.setColumnsWidth(0, 2, 2, 150)

    expect(extractedColumns(model)).toEqual({ B: { width: 150 }, C: { width: 200 } })
  })
})
