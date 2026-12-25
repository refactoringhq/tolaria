import {
  getIronCalcMock,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SheetEditor } from './SheetEditor'

const ironCalcMock = getIronCalcMock()

type CanvasSize = { height: number; width: number }
type CanvasRect = Omit<DOMRect, 'toJSON'>

function renderBudgetSheet() {
  render(
    <SheetEditor
      content={'---\ntype: Sheet\n---\nMetric,January'}
      path="/vault/budget.md"
      onContentChange={vi.fn()}
    />,
  )
}

function mockDocumentZoom(zoom: string) {
  const originalGetComputedStyle = window.getComputedStyle.bind(window)
  return vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudoElement) => {
    const style = originalGetComputedStyle(element, pseudoElement)
    if (element === document.documentElement) {
      Object.defineProperty(style, 'zoom', {
        configurable: true,
        value: zoom,
      })
    }
    return style
  })
}

function setCanvasGeometry(canvas: HTMLElement, canvasSize: CanvasSize | null, rect: CanvasRect) {
  if (canvasSize) {
    Object.defineProperty(canvas, 'clientWidth', {
      configurable: true,
      value: canvasSize.width,
    })
    Object.defineProperty(canvas, 'clientHeight', {
      configurable: true,
      value: canvasSize.height,
    })
  }
  canvas.getBoundingClientRect = () => ({
    ...rect,
    toJSON: () => ({}),
  })
}

function expectAccentBorders(element: HTMLElement) {
  expect(element.style.borderRightColor).toBe('var(--accent-blue)')
  expect(element.style.borderBottomColor).toBe('var(--accent-blue)')
  expect(element.style.borderLeftColor).toBe('var(--accent-blue)')
}

function expectSelectionOutline(outline: HTMLElement) {
  expectAccentBorders(outline)
  expect(outline.style.boxSizing).toBe('border-box')
  expect(outline.style.width).toBe('104px')
  expect(outline.style.height).toBe('24px')
  expect(outline.style.borderRadius).toBe('0px')
  expect(outline.style.boxShadow).toBe('')
}

function expectRangeOutline(rangeOutline: HTMLElement) {
  expect(rangeOutline.style.borderTopColor).toBe('var(--accent-blue)')
  expectAccentBorders(rangeOutline)
  expect(rangeOutline.style.backgroundColor).toBe('var(--accent-blue-light)')
  expect(rangeOutline.style.boxSizing).toBe('border-box')
  expect(rangeOutline.style.width).toBe('102px')
  expect(rangeOutline.style.height).toBe('62px')
  expect(rangeOutline.style.borderRadius).toBe('0px')
}

function expectEditingOutline(editingOutline: HTMLElement) {
  expect(editingOutline.style.borderTopColor).toBe('var(--accent-blue)')
  expectAccentBorders(editingOutline)
  expect(editingOutline.style.boxSizing).toBe('border-box')
  expect(editingOutline.style.left).toBe('9px')
  expect(editingOutline.style.top).toBe('19px')
  expect(editingOutline.style.width).toBe('106px')
  expect(editingOutline.style.height).toBe('26px')
  expect(editingOutline.style.borderRadius).toBe('0px')
}

const zoomPointerCases = [
  {
    canvasSize: null,
    expectedPointer: {
      clientX: 200,
      clientY: 140,
      pageX: 200,
      pageY: 140,
    },
    name: 'normalizes IronCalc pointer coordinates when app zoom is active',
    pointer: {
      clientX: 250,
      clientY: 190,
      pageX: 250,
      pageY: 190,
    },
    rect: {
      bottom: 440,
      height: 400,
      left: 100,
      right: 700,
      top: 40,
      width: 600,
      x: 100,
      y: 40,
    },
    zoom: '150%',
  },
  {
    canvasSize: {
      height: 860,
      width: 1600,
    },
    expectedPointer: {
      clientX: 592.5,
      clientY: 214.5,
      pageX: 592.5,
      pageY: 214.5,
    },
    name: 'uses the rendered canvas scale when normalizing zoomed pointer coordinates',
    pointer: {
      clientX: 474,
      clientY: 178,
      pageX: 474,
      pageY: 178,
    },
    rect: {
      bottom: 720,
      height: 688,
      left: 0,
      right: 1280,
      top: 32,
      width: 1280,
      x: 0,
      y: 32,
    },
    zoom: '80%',
  },
]

describe('SheetEditor selection chrome and zoom', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('retints IronCalc selection chrome, squares its corners, expands borders, and hides the fill handle', async () => {
    renderBudgetSheet()

    await screen.findByTestId('ironcalc-workbook')
    const outline = screen.getByTestId('mock-selection-outline')
    const handle = screen.getByTestId('mock-selection-handle')
    const formulaInput = screen.getByTestId('mock-formula-input')

    await waitFor(() => {
      expect(outline.style.borderTopColor).toBe('var(--accent-blue)')
    })
    expectSelectionOutline(outline)
    expectRangeOutline(screen.getByTestId('mock-range-outline'))
    expectEditingOutline(screen.getByTestId('mock-editing-outline'))
    expect(handle.style.visibility).toBe('hidden')
    expect(handle.style.pointerEvents).toBe('none')
    expect(formulaInput.style.caretColor).toBe('var(--accent-blue)')
  })
})

describe('SheetEditor selection chrome and zoom', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it.each(zoomPointerCases)('$name', async ({ canvasSize, expectedPointer, pointer, rect, zoom }) => {
    const getComputedStyleSpy = mockDocumentZoom(zoom)

    try {
      renderBudgetSheet()

      const workbookRoot = await screen.findByTestId('ironcalc-workbook')
      setCanvasGeometry(screen.getByTestId('mock-sheet-canvas'), canvasSize, rect)

      fireEvent.pointerDown(workbookRoot, {
        ...pointer,
        pointerId: 1,
        pointerType: 'mouse',
      })

      expect(ironCalcMock.state.lastPointer).toEqual(expectedPointer)
    } finally {
      getComputedStyleSpy.mockRestore()
    }
  })
})

describe('SheetEditor selection chrome and zoom', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('refreshes the workbook when app zoom changes', async () => {
    renderBudgetSheet()

    await screen.findByTestId('ironcalc-workbook')
    const editor = screen.getByTestId('sheet-editor')
    const rendersBeforeZoom = ironCalcMock.state.workbookRenders
    const getComputedStyleSpy = mockDocumentZoom('80%')

    try {
      fireEvent(window, new Event('laputa-zoom-change'))

      await waitFor(() => {
        expect(ironCalcMock.state.workbookRenders).toBeGreaterThan(rendersBeforeZoom)
      })
      expect(editor.style.width).toBe('')
      expect(editor.style.height).toBe('')
      expect(editor.style.flex).toBe('')
    } finally {
      getComputedStyleSpy.mockRestore()
    }
  })
})
