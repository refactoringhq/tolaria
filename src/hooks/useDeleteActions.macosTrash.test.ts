import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import { useDeleteActions } from './useDeleteActions'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('../mock-tauri', () => ({ isTauri: () => true, mockInvoke: vi.fn() }))

function renderDeleteActions(setToastMessage = vi.fn()) {
  return renderHook(() => useDeleteActions({
    onDeselectNote: vi.fn(),
    removeEntry: vi.fn(),
    refreshModifiedFiles: vi.fn(),
    reloadVault: vi.fn(),
    setToastMessage,
  }))
}

describe('useDeleteActions in the macOS app', () => {
  beforeEach(() => {
    mockMacosPlatform()
    invoke.mockImplementation((_command: string, args: { paths: string[] }) => Promise.resolve(args.paths))
  })

  afterEach(() => vi.restoreAllMocks())

  it('offers to move one note to the Trash', async () => {
    const setToastMessage = vi.fn()
    const { result } = renderDeleteActions(setToastMessage)

    await act(() => result.current.handleDeleteNote('/vault/a.md'))
    expect(result.current.confirmDelete).toMatchObject({
      title: 'Move note to Trash?',
      confirmLabel: 'Move to Trash',
    })

    await act(async () => result.current.confirmDelete?.onConfirm())
    expect(setToastMessage).toHaveBeenLastCalledWith('Note moved to Trash')
  })

  it('counts the notes when several move to the Trash', () => {
    const { result } = renderDeleteActions()

    act(() => result.current.handleBulkDeletePermanently(['/vault/a.md', '/vault/b.md']))

    expect(result.current.confirmDelete?.title).toBe('Move 2 notes to Trash?')
  })
})
