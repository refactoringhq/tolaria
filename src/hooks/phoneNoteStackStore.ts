import { useCallback, useSyncExternalStore } from 'react'
import type { VaultEntry } from '../types'

/**
 * What the phone layout (TOL-193) tells the panes it does not render: whether it is active,
 * the way back to the list, and how to show a note. Published by usePhoneNoteStack, read by
 * the editor pane's back bar and the note list.
 */
export interface PhoneNoteStackControls {
  active: boolean
  pane: 'navigation' | 'list' | 'note'
  backToList: () => void
  showNavigation: () => void
  showList: () => void
  showNote: () => void
  /** Shows what stands in the note's place without an address of its own: a deleted note (TOL-642). */
  showPreview: () => void
}

type NoteOpener = (entry: VaultEntry) => unknown

function ignore(): void {
  // Nothing to do off the phone layout.
}

const INACTIVE: PhoneNoteStackControls = {
  active: false,
  pane: 'list',
  backToList: ignore,
  showNavigation: ignore,
  showList: ignore,
  showNote: ignore,
  showPreview: ignore,
}

let current = INACTIVE
const listeners = new Set<() => void>()

export function publishPhoneNoteStack(controls: PhoneNoteStackControls | null): void {
  current = controls ?? INACTIVE
  listeners.forEach((listener) => { listener() })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Read outside of React too, by a command that moves the stack. */
export function phoneNoteStackControls(): PhoneNoteStackControls {
  return current
}

/** Whether a phone shows the list or the sidebar, with the open note out of sight behind it. */
export function isNotePageHidden(): boolean {
  return current.active && current.pane !== 'note'
}

export function usePhoneNoteStackControls(): PhoneNoteStackControls {
  return useSyncExternalStore(subscribe, phoneNoteStackControls, phoneNoteStackControls)
}

/** The list's opener; on the phone a tapped note is then shown, the already open one included. */
export function usePhoneNoteOpener<T extends NoteOpener>(open: T): T | NoteOpener {
  const { active, showNote } = usePhoneNoteStackControls()
  const openAndShow = useCallback(async (entry: VaultEntry) => {
    await open(entry)
    showNote()
  }, [open, showNote])
  return active ? openAndShow : open
}
