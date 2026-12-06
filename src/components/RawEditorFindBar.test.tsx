import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EditorView } from '@codemirror/view'
import { setEditorFindHighlight } from '../extensions/editorFindHighlight'
import { mockMacosPlatform } from '../test/macosPlatform'
import { RawEditorFindBar } from './RawEditorFindBar'

function lastHighlightValue(view: EditorView) {
  const specification = vi.mocked(view.dispatch).mock.calls.at(-1)?.[0]
  const effects = Array.isArray(specification?.effects)
    ? specification.effects
    : [specification?.effects]
  return effects.find(effect => effect?.is(setEditorFindHighlight))?.value
}

function renderFindBar(overrides: Partial<React.ComponentProps<typeof RawEditorFindBar>> = {}) {
  const view = {
    dispatch: vi.fn(),
    focus: vi.fn(),
  } as unknown as EditorView
  const props = {
    doc: 'Alpha beta Alpha',
    locale: 'en' as const,
    onClose: vi.fn(),
    onReplaceOpenChange: vi.fn(),
    open: true,
    path: '/vault/a.md',
    replaceOpen: false,
    request: { id: 1, path: '/vault/a.md', replace: false },
    viewRef: { current: view },
    ...overrides,
  }

  const rendered = render(<RawEditorFindBar {...props} />)
  return {
    props,
    rerender: (nextOverrides: Partial<React.ComponentProps<typeof RawEditorFindBar>>) => {
      rendered.rerender(<RawEditorFindBar {...props} {...nextOverrides} />)
    },
    view,
  }
}

describe('RawEditorFindBar', () => {
  it('finds matches and moves the CodeMirror selection', async () => {
    const { view } = renderFindBar()

    const input = screen.getByTestId('raw-editor-find-input')
    input.focus()

    fireEvent.change(input, {
      target: { value: 'Alpha' },
    })

    await waitFor(() => {
      expect(screen.getByTestId('raw-editor-find-count')).toHaveTextContent('1 / 2')
      expect(view.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
        selection: { anchor: 0, head: 5 },
      }))
    })
    expect(input).toHaveFocus()
    expect(view.focus).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Next match' }))

    await waitFor(() => {
      expect(screen.getByTestId('raw-editor-find-count')).toHaveTextContent('2 / 2')
      expect(view.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
        selection: { anchor: 11, head: 16 },
      }))
    })
  })

  it('moves between matches with Cmd+G and Cmd+Shift+G on macOS', async () => {
    mockMacosPlatform()
    renderFindBar()
    fireEvent.change(screen.getByTestId('raw-editor-find-input'), { target: { value: 'Alpha' } })

    fireEvent.keyDown(document.body, { key: 'g', metaKey: true })
    await waitFor(() => expect(screen.getByTestId('raw-editor-find-count')).toHaveTextContent('2 / 2'))

    fireEvent.keyDown(document.body, { key: 'G', metaKey: true, shiftKey: true })
    await waitFor(() => expect(screen.getByTestId('raw-editor-find-count')).toHaveTextContent('1 / 2'))
    vi.restoreAllMocks()
  })

  it('opens replace mode and dispatches regex replacement changes', async () => {
    const onReplaceOpenChange = vi.fn()
    const { view } = renderFindBar({
      doc: 'foo-123 foo-456',
      onReplaceOpenChange,
      replaceOpen: true,
      request: { id: 2, path: '/vault/a.md', replace: true },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Use regular expression' }))
    fireEvent.change(screen.getByTestId('raw-editor-find-input'), {
      target: { value: 'foo-(\\d+)' },
    })
    fireEvent.change(screen.getByTestId('raw-editor-replace-input'), {
      target: { value: 'bar-$1' },
    })

    await waitFor(() => {
      expect(screen.getByTestId('raw-editor-find-count')).toHaveTextContent('1 / 2')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

    expect(view.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
      changes: { from: 0, insert: 'bar-123', to: 7 },
      selection: { anchor: 0, head: 7 },
    }))
    expect(view.focus).toHaveBeenCalled()
    expect(onReplaceOpenChange).toHaveBeenCalledWith(true)
  })

  it('keeps the editor selection in place when document edits change the matches', async () => {
    const { rerender, view } = renderFindBar()

    fireEvent.change(screen.getByTestId('raw-editor-find-input'), {
      target: { value: 'Alpha' },
    })

    await waitFor(() => {
      expect(view.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
        selection: { anchor: 0, head: 5 },
      }))
    })

    vi.mocked(view.dispatch).mockClear()
    rerender({ doc: 'Xlpha beta Alpha' })

    await waitFor(() => {
      expect(screen.getByTestId('raw-editor-find-count')).toHaveTextContent('1 / 1')
    })
    expect(view.dispatch).toHaveBeenCalledTimes(1)
    expect(vi.mocked(view.dispatch).mock.calls[0]?.[0]).not.toHaveProperty('selection')
    expect(lastHighlightValue(view)).toEqual(expect.objectContaining({ from: 11, to: 16 }))

    fireEvent.click(screen.getByRole('button', { name: 'Next match' }))

    await waitFor(() => {
      expect(view.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
        selection: { anchor: 11, head: 16 },
      }))
    })
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    const { view } = renderFindBar({ onClose })

    fireEvent.keyDown(screen.getByTestId('raw-editor-find-bar'), { key: 'Escape' })

    expect(onClose).toHaveBeenCalled()
    expect(lastHighlightValue(view)).toBeNull()
  })

  it('clears the active highlight when the query has no matches', async () => {
    const { view } = renderFindBar()

    fireEvent.change(screen.getByTestId('raw-editor-find-input'), {
      target: { value: 'missing' },
    })

    await waitFor(() => {
      expect(screen.getByTestId('raw-editor-find-count')).toHaveTextContent('No matches')
      expect(lastHighlightValue(view)).toBeNull()
    })
  })
})
