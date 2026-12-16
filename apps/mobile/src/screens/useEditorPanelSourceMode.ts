import { useEffect } from 'react'
import {
  type RegisterMobileEditorCommands,
  useRegisteredMobileEditorCommands,
} from '../workspace/mobileEditorCommands'
import { mobileNoteActionMode } from '../workspace/mobileNoteActionMode'
import type { MobileNote } from '../workspace/mobileWorkspaceModel'
import type { EditorEditingMode, EditorFileMode } from './TabletEditorPanel.types'
import { useEditorModeSwitch } from './useEditorModeSwitch'
import { useNoteEditorMode } from './useNoteEditorMode'

type EditorPanelSourceModeOptions = {
  initialEditingMode: EditorEditingMode
  note: MobileNote | null
  onRawEditorActiveChange?: (active: boolean) => void
  onRegisterEditorCommands?: RegisterMobileEditorCommands
}

export function editorFileMode(note: MobileNote): EditorFileMode {
  const actionMode = mobileNoteActionMode(note)
  if (actionMode === 'binary-file') return 'binary'
  return actionMode === 'text-file' ? 'text' : 'markdown'
}

export function rawEditorActive(fileMode: EditorFileMode | null, editingMode: EditorEditingMode) {
  return fileMode === 'markdown' && editingMode === 'source'
}

// Owns the raw-editor toggle: the per-note mode, the registered command and the phone menu's state report.
export function useEditorPanelSourceMode(options: EditorPanelSourceModeOptions) {
  const { note, onRawEditorActiveChange } = options
  const { mode: editingMode, toggle: changeEditingMode } = useNoteEditorMode(note?.id, options.initialEditingMode)
  const { toggle, failed } = useEditorModeSwitch(note?.id, changeEditingMode)
  const fileMode = note ? editorFileMode(note) : null
  useRegisteredMobileEditorCommands(options.onRegisterEditorCommands, {
    toggleRawEditor: fileMode === 'markdown' ? toggle : undefined,
  })
  const active = rawEditorActive(fileMode, editingMode)
  useEffect(() => {
    onRawEditorActiveChange?.(active)
  }, [active, onRawEditorActiveChange])
  return { editingMode, failed, toggle }
}
