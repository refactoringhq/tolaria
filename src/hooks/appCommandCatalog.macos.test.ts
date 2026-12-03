import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMacosPlatform } from '../test/macosPlatform'
import {
  APP_COMMAND_IDS,
  findShortcutCommandIdForEvent,
  getAppCommandShortcutDisplay,
  getShortcutEventInit,
} from './appCommandCatalog'

function commandFor(init: KeyboardEventInit) {
  return findShortcutCommandIdForEvent(new KeyboardEvent('keydown', { metaKey: true, ...init }))
}

describe('macOS command shortcuts', () => {
  beforeEach(() => mockMacosPlatform())

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('toggles organized with Control+Cmd+E and leaves Cmd+E to the editor', () => {
    expect(commandFor({ key: 'e', code: 'KeyE', ctrlKey: true })).toBe(APP_COMMAND_IDS.noteToggleOrganized)
    expect(commandFor({ key: 'e', code: 'KeyE' })).toBeNull()
    expect(getAppCommandShortcutDisplay(APP_COMMAND_IDS.noteToggleOrganized)).toBe('⌃⌘E')
  })

  it('finds and replaces with Option+Cmd+F', () => {
    expect(commandFor({ key: 'ƒ', code: 'KeyF', altKey: true })).toBe(APP_COMMAND_IDS.editReplaceInNote)
  })

  it('exports as PDF with Cmd+P and keeps Cmd+O for Quick Open', () => {
    expect(commandFor({ key: 'p', code: 'KeyP' })).toBe(APP_COMMAND_IDS.noteExportPdf)
    expect(commandFor({ key: 'o', code: 'KeyO' })).toBe(APP_COMMAND_IDS.fileQuickOpen)
  })

  it('pastes without formatting with Option+Shift+Cmd+V as well', () => {
    expect(commandFor({ key: '◊', code: 'KeyV', altKey: true, shiftKey: true })).toBe(APP_COMMAND_IDS.editPastePlainText)
    expect(commandFor({ key: 'v', code: 'KeyV', shiftKey: true })).toBe(APP_COMMAND_IDS.editPastePlainText)
  })

  it('toggles Properties with Option+Cmd+I', () => {
    expect(commandFor({ key: 'ˆ', code: 'KeyI', altKey: true })).toBe(APP_COMMAND_IDS.viewToggleProperties)
    expect(commandFor({ key: 'i', code: 'KeyI', shiftKey: true })).toBeNull()
  })

  it('matches by key position when the layout types another character', () => {
    expect(commandFor({ key: 'у', code: 'KeyE', ctrlKey: true })).toBe(APP_COMMAND_IDS.noteToggleOrganized)
    expect(commandFor({ key: '.', code: 'KeyE', ctrlKey: true })).toBeNull()
  })

  it('creates matching keyboard events', () => {
    expect(commandFor(getShortcutEventInit(APP_COMMAND_IDS.noteToggleOrganized) ?? {}))
      .toBe(APP_COMMAND_IDS.noteToggleOrganized)
  })

  it('keeps the web build shortcuts', () => {
    vi.stubEnv('VITE_TOLARIA_WEB_BUILD', 'true')

    expect(commandFor({ key: 'e', code: 'KeyE', ctrlKey: true })).toBeNull()
    expect(getAppCommandShortcutDisplay(APP_COMMAND_IDS.noteToggleOrganized)).toBeUndefined()
  })
})
