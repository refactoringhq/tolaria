import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { formatShortcutDisplay } from './appCommandCatalog'
import { useCommandRegistry } from './useCommandRegistry'
import { findCommand, makeConfig } from './useCommandRegistry.testUtils'

describe('commands for the active note and the note list', () => {
  it('includes set-note-icon command in Note group', () => {
    const config = makeConfig({ onSetNoteIcon: vi.fn() })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'set-note-icon')
    expect(cmd).toBeDefined()
    expect(cmd?.group).toBe('Note')
    expect(cmd?.label).toBe('Set Note Icon')
  })

  it('set-note-icon is enabled when active note and callback exist', () => {
    const config = makeConfig({ onSetNoteIcon: vi.fn() })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'set-note-icon')
    expect(cmd?.enabled).toBe(true)
  })

  it('set-note-icon is disabled when no active note', () => {
    const config = makeConfig({ activeTabPath: null, onSetNoteIcon: vi.fn() })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'set-note-icon')
    expect(cmd?.enabled).toBe(false)
  })

  it('remove-note-icon is enabled when active note has icon', () => {
    const config = makeConfig({ onRemoveNoteIcon: vi.fn(), activeNoteHasIcon: true })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'remove-note-icon')
    expect(cmd?.enabled).toBe(true)
  })

  it('remove-note-icon is disabled when active note has no icon', () => {
    const config = makeConfig({ onRemoveNoteIcon: vi.fn(), activeNoteHasIcon: false })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'remove-note-icon')
    expect(cmd?.enabled).toBe(false)
  })

  it('set-note-icon executes callback', () => {
    const onSetNoteIcon = vi.fn()
    const config = makeConfig({ onSetNoteIcon })
    const { result } = renderHook(() => useCommandRegistry(config))
    findCommand(result.current, 'set-note-icon')?.execute()
    expect(onSetNoteIcon).toHaveBeenCalled()
  })

  it('includes Change Note Type when the active note can be retargeted', () => {
    const onChangeNoteType = vi.fn()
    const config = makeConfig({ onChangeNoteType })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'change-note-type')

    expect(cmd).toBeDefined()
    expect(cmd?.enabled).toBe(true)

    cmd?.execute()
    expect(onChangeNoteType).toHaveBeenCalledOnce()
  })

  it('exposes command palette actions for changing the focused editor block type', () => {
    const onTurnCurrentBlockInto = vi.fn()
    const config = makeConfig({ onTurnCurrentBlockInto })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'turn-current-block-into-heading-2')

    expect(cmd).toMatchObject({
      enabled: true,
      group: 'Note',
      label: 'Turn Current Block into Heading 2',
    })
    expect(cmd?.keywords).toEqual(expect.arrayContaining([
      'block',
      'convert',
      'heading',
      'turn into',
    ]))
    expect(findCommand(result.current, 'turn-current-block-into-code-block')?.shortcut).toBe(
      formatShortcutDisplay({ display: '⌘⇧`' }),
    )

    cmd?.execute()

    expect(onTurnCurrentBlockInto).toHaveBeenCalledWith(expect.objectContaining({
      key: 'heading-2',
      props: { level: 2 },
      type: 'heading',
    }))
  })

  it('disables focused block type commands outside markdown notes', () => {
    const config = makeConfig({
      activeTabPath: '/vault/Attachments/photo.png',
      entries: [{ path: '/vault/Attachments/photo.png', title: 'photo.png', fileKind: 'binary' }],
      onTurnCurrentBlockInto: vi.fn(),
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    expect(findCommand(result.current, 'turn-current-block-into-heading-2')?.enabled).toBe(false)
  })

  it('enables Move Note to Folder only when another folder destination exists', () => {
    const onMoveNoteToFolder = vi.fn()
    const { result, rerender } = renderHook(
      (props) => useCommandRegistry(props),
      {
        initialProps: makeConfig({
          onMoveNoteToFolder,
          canMoveNoteToFolder: true,
        }),
      },
    )

    expect(findCommand(result.current, 'move-note-to-folder')?.enabled).toBe(true)
    findCommand(result.current, 'move-note-to-folder')?.execute()
    expect(onMoveNoteToFolder).toHaveBeenCalledOnce()

    rerender(makeConfig({
      onMoveNoteToFolder,
      canMoveNoteToFolder: false,
    }))
    expect(findCommand(result.current, 'move-note-to-folder')?.enabled).toBe(false)
  })

  it('includes restore deleted note command when provided', () => {
    const config = makeConfig({ onRestoreDeletedNote: vi.fn(), canRestoreDeletedNote: true })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'restore-deleted-note')
    expect(cmd).toBeDefined()
    expect(cmd?.enabled).toBe(true)
  })

  it('disables restore deleted note when there is no deleted preview', () => {
    const config = makeConfig({ onRestoreDeletedNote: vi.fn(), canRestoreDeletedNote: false })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'restore-deleted-note')
    expect(cmd?.enabled).toBe(false)
  })

  it('includes Customize Inbox columns when the Inbox action is available', () => {
    const onCustomizeNoteListColumns = vi.fn()
    const config = makeConfig({
      selection: { kind: 'filter', filter: 'inbox' },
      onCustomizeNoteListColumns,
      canCustomizeNoteListColumns: true,
    })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'customize-note-list-columns')
    expect(cmd).toBeDefined()
    expect(cmd?.enabled).toBe(true)
    expect(cmd?.label).toBe('Customize Inbox columns')

    cmd?.execute()
    expect(onCustomizeNoteListColumns).toHaveBeenCalled()
  })

  it('includes Customize All Notes columns in the all-notes view', () => {
    const config = makeConfig({
      selection: { kind: 'filter', filter: 'all' },
      onCustomizeNoteListColumns: vi.fn(),
      canCustomizeNoteListColumns: true,
    })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'customize-note-list-columns')
    expect(cmd).toBeDefined()
    expect(cmd?.enabled).toBe(true)
    expect(cmd?.label).toBe('Customize All Notes columns')
  })

  it('disables note-list column customization outside supported views', () => {
    const config = makeConfig({
      selection: { kind: 'sectionGroup', type: 'Book' },
      onCustomizeNoteListColumns: vi.fn(),
      canCustomizeNoteListColumns: false,
    })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'customize-note-list-columns')
    expect(cmd?.enabled).toBe(false)
  })

  it('provides a command-palette action to toggle the collection layout', () => {
    const dispatch = vi.spyOn(window, 'dispatchEvent')
    const { result } = renderHook(() => useCommandRegistry(makeConfig()))
    const command = findCommand(result.current, 'toggle-collection-layout')

    expect(command?.enabled).toBe(true)
    expect(command?.label).toBe('Toggle Note List Layout')
    command?.execute()
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'laputa:toggle-collection-layout' }))
    dispatch.mockRestore()
  })

  it('shows Cmd+E on toggle organized and removes it from archive note', () => {
    const config = makeConfig()
    const { result } = renderHook(() => useCommandRegistry(config))
    expect(findCommand(result.current, 'toggle-organized')?.shortcut).toBe(
      formatShortcutDisplay({ display: '⌘E' }),
    )
    expect(findCommand(result.current, 'archive-note')?.shortcut).toBeUndefined()
  })

  it('exposes undo and redo commands only when action history has entries', () => {
    const onUndo = vi.fn()
    const onRedo = vi.fn()
    const { result, rerender } = renderHook(
      (props) => useCommandRegistry(props),
      {
        initialProps: makeConfig({
          onUndo,
          onRedo,
          canUndo: true,
          canRedo: false,
          undoLabel: 'Archive Note',
          redoLabel: null,
        }),
      },
    )

    expect(findCommand(result.current, 'undo-action')).toMatchObject({
      enabled: true,
      label: 'Undo Archive Note',
      shortcut: formatShortcutDisplay({ display: '⌘Z' }),
    })
    expect(findCommand(result.current, 'redo-action')).toMatchObject({
      enabled: false,
      label: 'Redo',
      shortcut: formatShortcutDisplay({ display: '⌘⇧Z' }),
    })

    findCommand(result.current, 'undo-action')?.execute()
    expect(onUndo).toHaveBeenCalledOnce()

    rerender(makeConfig({
      onUndo,
      onRedo,
      canUndo: false,
      canRedo: true,
      undoLabel: null,
      redoLabel: 'Archive Note',
    }))

    expect(findCommand(result.current, 'undo-action')?.enabled).toBe(false)
    expect(findCommand(result.current, 'redo-action')).toMatchObject({
      enabled: true,
      label: 'Redo Archive Note',
    })
  })

  it('removes AI commands when AI features are disabled', () => {
    const config = makeConfig({
      aiFeaturesEnabled: false,
      onToggleAIChat: vi.fn(),
      onOpenAiAgents: vi.fn(),
      aiAgentsStatus: {
        claude_code: { status: 'installed', version: '1.0.0' },
        codex: { status: 'missing', version: null },
        copilot: { status: 'missing', version: null },
        opencode: { status: 'missing', version: null },
        pi: { status: 'missing', version: null },
        antigravity: { status: 'missing', version: null },
        kiro: { status: 'missing', version: null },
        hermes: { status: 'missing', version: null },
      },
      selectedAiAgent: 'claude_code',
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    expect(findCommand(result.current, 'toggle-ai-panel')).toBeUndefined()
    expect(findCommand(result.current, 'new-ai-chat')).toBeUndefined()
    expect(findCommand(result.current, 'open-ai-agents')).toBeUndefined()
  })

  it('exposes active file actions when a note is selected', () => {
    const onRevealActiveFile = vi.fn()
    const onCopyActiveFilePath = vi.fn()
    const onCopyActiveDeepLink = vi.fn()
    const onExportNoteAsPdf = vi.fn()
    const config = makeConfig({
      activeTabPath: '/vault/current.md',
      entries: [{ path: '/vault/current.md', title: 'Current', fileKind: 'markdown' }],
      onRevealActiveFile,
      onCopyActiveFilePath,
      onCopyActiveDeepLink,
      onExportNoteAsPdf,
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    expect(findCommand(result.current, 'reveal-active-file')).toMatchObject({
      enabled: true,
      group: 'Note',
      label: 'Reveal in Finder',
    })
    expect(findCommand(result.current, 'copy-active-file-path')).toMatchObject({
      enabled: true,
      group: 'Note',
      label: 'Copy File Path',
    })
    expect(findCommand(result.current, 'copy-active-deep-link')).toMatchObject({
      enabled: true,
      group: 'Note',
      label: 'Copy deep link to current item',
    })
    expect(findCommand(result.current, 'export-note-pdf')).toMatchObject({
      enabled: true,
      group: 'Note',
      label: 'Export note as PDF',
    })

    findCommand(result.current, 'reveal-active-file')?.execute()
    findCommand(result.current, 'copy-active-file-path')?.execute()
    findCommand(result.current, 'copy-active-deep-link')?.execute()
    findCommand(result.current, 'export-note-pdf')?.execute()

    expect(onRevealActiveFile).toHaveBeenCalledWith('/vault/current.md')
    expect(onCopyActiveFilePath).toHaveBeenCalledWith('/vault/current.md')
    expect(onCopyActiveDeepLink).toHaveBeenCalledWith('/vault/current.md')
    expect(onExportNoteAsPdf).toHaveBeenCalledOnce()
  })

  it('only enables file-kind specific actions for supported active files', () => {
    const onOpenActiveFileExternal = vi.fn()
    const onExportNoteAsPdf = vi.fn()
    const { result, rerender } = renderHook(
      (props) => useCommandRegistry(props),
      {
        initialProps: makeConfig({
          activeTabPath: '/vault/current.md',
          entries: [{ path: '/vault/current.md', title: 'Current', fileKind: 'markdown' }],
          onOpenActiveFileExternal,
          onExportNoteAsPdf,
        }),
      },
    )

    expect(findCommand(result.current, 'open-active-file-external')?.enabled).toBe(false)
    expect(findCommand(result.current, 'export-note-pdf')?.enabled).toBe(true)

    rerender(makeConfig({
      activeTabPath: '/vault/Attachments/photo.png',
      entries: [{ path: '/vault/Attachments/photo.png', title: 'photo.png', fileKind: 'binary' }],
      onOpenActiveFileExternal,
      onExportNoteAsPdf,
    }))

    const command = findCommand(result.current, 'open-active-file-external')
    expect(command?.enabled).toBe(true)
    expect(findCommand(result.current, 'export-note-pdf')?.enabled).toBe(false)
    command?.execute()
    expect(onOpenActiveFileExternal).toHaveBeenCalledWith('/vault/Attachments/photo.png')
  })

  it('offers a new window for the note only where the app can open one', () => {
    const onOpenInNewWindow = vi.fn()
    const { result, rerender } = renderHook(
      (props) => useCommandRegistry(props),
      { initialProps: makeConfig({ onOpenInNewWindow }) },
    )
    const openInNewWindow = () => findCommand(result.current, 'open-in-new-window')

    expect(openInNewWindow()?.enabled).toBe(true)
    openInNewWindow()?.execute()
    expect(onOpenInNewWindow).toHaveBeenCalledOnce()

    rerender(makeConfig({ onOpenInNewWindow: undefined }))
    expect(openInNewWindow()?.enabled).toBe(false)
  })

  it('disables Toggle Raw Editor when the active file cannot switch to rich mode', () => {
    const config = makeConfig({ onToggleRawEditor: undefined })
    const { result } = renderHook(() => useCommandRegistry(config))
    expect(findCommand(result.current, 'toggle-raw-editor')?.enabled).toBe(false)
  })
})
