import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NEW_AI_CHAT_EVENT, OPEN_AI_CHAT_EVENT } from '../utils/aiPromptBridge'
import { formatShortcutDisplay } from './appCommandCatalog'
import { groupSortKey, useCommandRegistry } from './useCommandRegistry'
import { findCommand, makeConfig } from './useCommandRegistry.testUtils'

function expectFolderCommandStates(overrides: Record<string, unknown>, expected: {
  copy: boolean
  delete: boolean
  rename: boolean
  reveal: boolean
}) {
  const { result } = renderHook(() => useCommandRegistry(makeConfig(overrides)))

  expect(findCommand(result.current, 'reveal-selected-folder')?.enabled).toBe(expected.reveal)
  expect(findCommand(result.current, 'copy-selected-folder-path')?.enabled).toBe(expected.copy)
  expect(findCommand(result.current, 'rename-folder')?.enabled).toBe(expected.rename)
  expect(findCommand(result.current, 'delete-folder')?.enabled).toBe(expected.delete)
}

describe('useCommandRegistry', () => {
  it('exposes command palette actions for note width modes', () => {
    const onSetNoteWidth = vi.fn()
    const config = makeConfig({ noteWidth: 'normal', onSetNoteWidth })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'set-note-width-wide')

    expect(cmd).toBeDefined()
    expect(cmd?.group).toBe('View')
    expect(cmd?.label).toBe('Use Wide Note Width')
    expect(cmd?.keywords).toContain('wide')

    cmd?.execute()

    expect(onSetNoteWidth).toHaveBeenCalledWith('wide')
  })

  it('exposes command palette actions for moving the selected saved view', () => {
    const onMoveSelectedViewUp = vi.fn()
    const onMoveSelectedViewDown = vi.fn()
    const config = makeConfig({
      selectedViewName: 'Active Projects',
      onMoveSelectedViewUp,
      onMoveSelectedViewDown,
      canMoveSelectedViewUp: true,
      canMoveSelectedViewDown: true,
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    const moveUp = findCommand(result.current, 'move-view-up')
    const moveDown = findCommand(result.current, 'move-view-down')

    expect(moveUp).toMatchObject({
      label: 'Move Active Projects Up',
      group: 'View',
      enabled: true,
    })
    expect(moveDown).toMatchObject({
      label: 'Move Active Projects Down',
      group: 'View',
      enabled: true,
    })

    moveUp?.execute()
    moveDown?.execute()

    expect(onMoveSelectedViewUp).toHaveBeenCalledOnce()
    expect(onMoveSelectedViewDown).toHaveBeenCalledOnce()
  })

  it('disables saved view move commands at list boundaries', () => {
    const config = makeConfig({
      selectedViewName: 'Top View',
      onMoveSelectedViewUp: vi.fn(),
      onMoveSelectedViewDown: vi.fn(),
      canMoveSelectedViewUp: false,
      canMoveSelectedViewDown: true,
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    expect(findCommand(result.current, 'move-view-up')?.enabled).toBe(false)
    expect(findCommand(result.current, 'move-view-down')?.enabled).toBe(true)
  })

  it('disables the command for the active note width mode', () => {
    const config = makeConfig({ noteWidth: 'wide' })
    const { result } = renderHook(() => useCommandRegistry(config))

    expect(findCommand(result.current, 'set-note-width-wide')?.enabled).toBe(false)
    expect(findCommand(result.current, 'set-note-width-normal')?.enabled).toBe(true)
  })

  it('exposes command palette actions for the default note width', () => {
    const onSetDefaultNoteWidth = vi.fn()
    const config = makeConfig({ defaultNoteWidth: 'normal', onSetDefaultNoteWidth })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'set-default-note-width-wide')

    expect(cmd).toMatchObject({
      label: 'Use Wide Note Width by Default',
      group: 'View',
      enabled: true,
    })

    cmd?.execute()
    expect(onSetDefaultNoteWidth).toHaveBeenCalledWith('wide')
  })

  it('exposes command palette actions for light and dark mode', () => {
    const onSetThemeMode = vi.fn()
    const config = makeConfig({ onSetThemeMode })
    const { result } = renderHook(() => useCommandRegistry(config))
    const lightMode = findCommand(result.current, 'use-light-mode')
    const darkMode = findCommand(result.current, 'use-dark-mode')
    const systemMode = findCommand(result.current, 'use-system-theme-mode')

    expect(lightMode).toMatchObject({
      label: 'Use Light Mode',
      enabled: true,
      group: 'Settings',
    })
    expect(darkMode).toMatchObject({
      label: 'Use Dark Mode',
      enabled: true,
      group: 'Settings',
    })
    expect(systemMode).toMatchObject({
      label: 'Use System Theme',
      enabled: true,
      group: 'Settings',
    })

    lightMode?.execute()
    darkMode?.execute()
    systemMode?.execute()

    expect(onSetThemeMode).toHaveBeenNthCalledWith(1, 'light')
    expect(onSetThemeMode).toHaveBeenNthCalledWith(2, 'dark')
    expect(onSetThemeMode).toHaveBeenNthCalledWith(3, 'system')
  })

  it('includes a New AI chat command that opens and resets the panel session', () => {
    vi.useFakeTimers()
    const config = makeConfig()
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'new-ai-chat')

    expect(cmd).toBeDefined()
    expect(cmd?.group).toBe('View')
    expect(cmd?.label).toBe('New AI chat')
    expect(cmd?.enabled).toBe(true)

    cmd?.execute()

    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: OPEN_AI_CHAT_EVENT }))
    vi.runOnlyPendingTimers()
    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: NEW_AI_CHAT_EVENT }))
    dispatchSpy.mockRestore()
    vi.useRealTimers()
  })

  it('omits Inbox navigation when the explicit workflow is disabled', () => {
    const config = makeConfig({ showInbox: false })
    const { result } = renderHook(() => useCommandRegistry(config))
    expect(findCommand(result.current, 'go-inbox')).toBeUndefined()
  })

  it('enables folder commands when a folder is selected', () => {
    expectFolderCommandStates({
      selection: { kind: 'folder', path: 'projects' },
      onRenameFolder: vi.fn(),
      onDeleteFolder: vi.fn(),
      onRevealSelectedFolder: vi.fn(),
      onCopySelectedFolderPath: vi.fn(),
    }, { copy: true, delete: true, rename: true, reveal: true })
  })

  it('disables folder commands outside folder selection', () => {
    expectFolderCommandStates({
      selection: { kind: 'filter', filter: 'all' },
      onRenameFolder: vi.fn(),
      onDeleteFolder: vi.fn(),
      onRevealSelectedFolder: vi.fn(),
      onCopySelectedFolderPath: vi.fn(),
    }, { copy: false, delete: false, rename: false, reveal: false })
  })

  it('keeps root folder reveal and copy commands enabled without destructive actions', () => {
    expectFolderCommandStates({
      selection: { kind: 'folder', path: '', rootPath: '/Users/luca/Laputa' },
      onRenameFolder: vi.fn(),
      onDeleteFolder: vi.fn(),
      onRevealSelectedFolder: vi.fn(),
      onCopySelectedFolderPath: vi.fn(),
    }, { copy: true, delete: false, rename: false, reveal: true })
  })

  it('executes folder command callbacks', () => {
    const onRenameFolder = vi.fn()
    const onDeleteFolder = vi.fn()
    const onRevealSelectedFolder = vi.fn()
    const onCopySelectedFolderPath = vi.fn()
    const config = makeConfig({
      selection: { kind: 'folder', path: 'projects' },
      onRenameFolder,
      onDeleteFolder,
      onRevealSelectedFolder,
      onCopySelectedFolderPath,
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    findCommand(result.current, 'reveal-selected-folder')?.execute()
    findCommand(result.current, 'copy-selected-folder-path')?.execute()
    findCommand(result.current, 'rename-folder')?.execute()
    findCommand(result.current, 'delete-folder')?.execute()

    expect(onRevealSelectedFolder).toHaveBeenCalledTimes(1)
    expect(onCopySelectedFolderPath).toHaveBeenCalledTimes(1)
    expect(onRenameFolder).toHaveBeenCalledTimes(1)
    expect(onDeleteFolder).toHaveBeenCalledTimes(1)
  })

  it('omits the removed daily-note command', () => {
    const config = makeConfig()
    const { result } = renderHook(() => useCommandRegistry(config))
    expect(findCommand(result.current, 'open-daily-note')).toBeUndefined()
  })

  it('includes Contribute in the Settings group when available', () => {
    const onOpenFeedback = vi.fn()
    const config = makeConfig({ onOpenFeedback })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'open-contribute')
    expect(cmd).toBeDefined()
    expect(cmd?.label).toBe('Contribute')
    expect(cmd?.group).toBe('Settings')
    expect(cmd?.enabled).toBe(true)

    cmd?.execute()
    expect(onOpenFeedback).toHaveBeenCalledOnce()
  })

  it('keeps a single canonical New Note command when generic note types are present', () => {
    const config = makeConfig({
      entries: [
        { path: '/type-note.md', title: 'Note', isA: 'Type' },
        { path: '/lowercase-note.md', title: 'lowercase-note', isA: 'note' },
      ],
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    const newNoteCommands = result.current.filter(command => command.label.toLowerCase() === 'new note')

    expect(newNoteCommands).toHaveLength(1)
    expect(newNoteCommands[0]).toMatchObject({
      id: 'create-note',
      shortcut: formatShortcutDisplay({ display: '⌘N' }),
    })
  })

  it('exposes a current-folder create command only when a folder is selected', () => {
    const onCreateNote = vi.fn()
    const { result } = renderHook(() => useCommandRegistry(makeConfig({
      onCreateNote,
      selection: { kind: 'folder', path: 'Projects/2026 Planning', rootPath: '/vault' },
    })))

    const command = findCommand(result.current, 'create-note-current-folder')
    expect(command).toMatchObject({
      label: 'Create New Note in Current Folder',
      group: 'Note',
      enabled: true,
    })

    command?.execute()
    expect(onCreateNote).toHaveBeenCalledWith(undefined, {
      creationPath: 'folder_command_palette',
      folderPath: 'Projects/2026 Planning',
      vaultPath: '/vault',
    })
  })

  it('exposes a sheet create command using note display metadata', () => {
    const onCreateNote = vi.fn()
    const { result } = renderHook(() => useCommandRegistry(makeConfig({ onCreateNote })))

    const command = findCommand(result.current, 'create-sheet')
    expect(command).toMatchObject({
      label: 'New Sheet',
      group: 'Note',
      enabled: true,
    })

    command?.execute()
    expect(onCreateNote).toHaveBeenCalledWith(undefined, {
      creationPath: 'cmd_sheet',
      format: 'sheet',
    })
  })

  it('disables the current-folder create command outside folder selections', () => {
    const { result } = renderHook(() => useCommandRegistry(makeConfig({
      selection: { kind: 'filter', filter: 'all' },
    })))

    expect(findCommand(result.current, 'create-note-current-folder')?.enabled).toBe(false)
  })

  it('exposes paste without formatting in the command palette', () => {
    const onPastePlainText = vi.fn()
    const { result } = renderHook(() => useCommandRegistry(makeConfig({ onPastePlainText })))
    const command = findCommand(result.current, 'paste-plain-text')

    expect(command).toMatchObject({
      label: 'Paste without formatting',
      group: 'Note',
      shortcut: formatShortcutDisplay({ display: '⌘⇧V' }),
      enabled: true,
    })

    command?.execute()
    expect(onPastePlainText).toHaveBeenCalledOnce()
  })

  it('keeps a single canonical New Type command when the Type definition exists', () => {
    const onCreateType = vi.fn()
    const onCreateNoteOfType = vi.fn()
    const config = makeConfig({
      onCreateType,
      onCreateNoteOfType,
      entries: [
        { path: '/type-definition.md', title: 'Type', isA: 'Type' },
        { path: '/recipe-definition.md', title: 'Recipe', isA: 'Type' },
      ],
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    const newTypeCommands = result.current.filter(command => command.label === 'New Type')

    expect(newTypeCommands).toHaveLength(1)
    expect(newTypeCommands[0]).toMatchObject({
      id: 'create-type',
      group: 'Note',
    })
    expect(findCommand(result.current, 'list-type')).toMatchObject({
      label: 'List Types',
      group: 'Navigation',
    })

    newTypeCommands[0].execute()
    expect(onCreateType).toHaveBeenCalledOnce()
    expect(onCreateNoteOfType).not.toHaveBeenCalled()
  })
})

describe('groupSortKey', () => {
  it('returns correct order for groups', () => {
    expect(groupSortKey('Navigation')).toBeLessThan(groupSortKey('Note'))
    expect(groupSortKey('Note')).toBeLessThan(groupSortKey('Git'))
    expect(groupSortKey('Git')).toBeLessThan(groupSortKey('View'))
  })
})
