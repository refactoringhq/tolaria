import {
  getIronCalcMock,
  resetSheetEditorTestState,
} from './SheetEditor.testUtils'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SheetEditor } from './SheetEditor'

const ironCalcMock = getIronCalcMock()

describe('SheetEditor selection chrome and zoom', () => {
  afterEach(() => {
    resetSheetEditorTestState()
  })

  it('retints IronCalc selection chrome, squares its corners, expands borders, and hides the fill handle', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const outline = screen.getByTestId('mock-selection-outline')
    const rangeOutline = screen.getByTestId('mock-range-outline')
    const editingOutline = screen.getByTestId('mock-editing-outline')
    const handle = screen.getByTestId('mock-selection-handle')
    const formulaInput = screen.getByTestId('mock-formula-input')

    await waitFor(() => {
      expect(outline.style.borderTopColor).toBe('var(--accent-blue)')
    })
    expect(outline.style.borderRightColor).toBe('var(--accent-blue)')
    expect(outline.style.borderBottomColor).toBe('var(--accent-blue)')
    expect(outline.style.borderLeftColor).toBe('var(--accent-blue)')
    expect(outline.style.boxSizing).toBe('border-box')
    expect(outline.style.width).toBe('104px')
    expect(outline.style.height).toBe('24px')
    expect(outline.style.borderRadius).toBe('0px')
    expect(outline.style.boxShadow).toBe('')
    expect(rangeOutline.style.borderTopColor).toBe('var(--accent-blue)')
    expect(rangeOutline.style.borderRightColor).toBe('var(--accent-blue)')
    expect(rangeOutline.style.borderBottomColor).toBe('var(--accent-blue)')
    expect(rangeOutline.style.borderLeftColor).toBe('var(--accent-blue)')
    expect(rangeOutline.style.backgroundColor).toBe('var(--accent-blue-light)')
    expect(rangeOutline.style.boxSizing).toBe('border-box')
    expect(rangeOutline.style.width).toBe('102px')
    expect(rangeOutline.style.height).toBe('62px')
    expect(rangeOutline.style.borderRadius).toBe('0px')
    expect(editingOutline.style.borderTopColor).toBe('var(--accent-blue)')
    expect(editingOutline.style.borderRightColor).toBe('var(--accent-blue)')
    expect(editingOutline.style.borderBottomColor).toBe('var(--accent-blue)')
    expect(editingOutline.style.borderLeftColor).toBe('var(--accent-blue)')
    expect(editingOutline.style.boxSizing).toBe('border-box')
    expect(editingOutline.style.left).toBe('9px')
    expect(editingOutline.style.top).toBe('19px')
    expect(editingOutline.style.width).toBe('106px')
    expect(editingOutline.style.height).toBe('26px')
    expect(editingOutline.style.borderRadius).toBe('0px')
    expect(handle.style.visibility).toBe('hidden')
    expect(handle.style.pointerEvents).toBe('none')
    expect(formulaInput.style.caretColor).toBe('var(--accent-blue)')
  })

  it.each([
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
  ])('$name', async ({ canvasSize, expectedPointer, pointer, rect, zoom }) => {
    const originalGetComputedStyle = window.getComputedStyle.bind(window)
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudoElement) => {
      const style = originalGetComputedStyle(element, pseudoElement)
      if (element === document.documentElement) {
        Object.defineProperty(style, 'zoom', {
          configurable: true,
          value: zoom,
        })
      }
      return style
    })

    try {
      render(
        <SheetEditor
          content={'---\ntype: Sheet\n---\nMetric,January'}
          path="/vault/budget.md"
          onContentChange={vi.fn()}
        />,
      )

      const workbookRoot = await screen.findByTestId('ironcalc-workbook')
      const canvas = screen.getByTestId('mock-sheet-canvas')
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

  it('refreshes the workbook when app zoom changes', async () => {
    render(
      <SheetEditor
        content={'---\ntype: Sheet\n---\nMetric,January'}
        path="/vault/budget.md"
        onContentChange={vi.fn()}
      />,
    )

    await screen.findByTestId('ironcalc-workbook')
    const editor = screen.getByTestId('sheet-editor')
    const rendersBeforeZoom = ironCalcMock.state.workbookRenders
    const originalGetComputedStyle = window.getComputedStyle.bind(window)
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudoElement) => {
      const style = originalGetComputedStyle(element, pseudoElement)
      if (element === document.documentElement) {
        Object.defineProperty(style, 'zoom', {
          configurable: true,
          value: '80%',
        })
      }
      return style
    })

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
