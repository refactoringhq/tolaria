import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isSharedListOpen, setSharedListOpen } from '../lib/sharing/sharedList'
import { getSharedNotesReader } from '../lib/sharing/sharedNotesReader'
import { isPublicLinkPage } from '../lib/sharing/sharedVaultLocation'
import type { WebRoute } from '../utils/webRoute'
import { publishPhoneNoteStack } from './phoneNoteStackStore'
import { useKeyboardAwareViewport } from './useKeyboardAwareViewport'
import { usePhoneLayout } from './usePhoneLayout'

/** Set on a history entry pushed while leaving the note list (useWebRouting). */
export const BACK_TO_NOTE_LIST_STATE_KEY = 'tolariaBackToNoteList'
/** On `<html>` while the phone layout is active; App.css lays the panes out from it. */
export const PHONE_PANE_ATTRIBUTE = 'data-phone-pane'

export type PhonePane = 'navigation' | 'list' | 'note'

/** The phone web layout (TOL-193): the note list, then the note, one pane at a time. */
export interface PhoneNoteStack {
  active: boolean
  pane: PhonePane
  /** The in-app back control. */
  backToList: () => void
  showNavigation: () => void
  showList: () => void
  showNote: () => void
}

/** What useWebRouting needs: the URL names no note while the phone shows the list. */
export interface NoteListPane {
  shown: boolean
  show: (shown: boolean) => void
}

interface PhoneNoteStackOptions {
  activeNotePath: string | null
  enabled: boolean
  initialRoute: WebRoute | null
  /** The last open note was restored: from here an opened note is shown. */
  ready: boolean
}

function enteredFromNoteList(): boolean {
  const state: unknown = window.history.state
  return typeof state === 'object' && state !== null && Reflect.get(state, BACK_TO_NOTE_LIST_STATE_KEY) === true
}

/** A note opened after startup (list, wikilink, search, back/forward) takes the screen. */
function useShowOpenedNote(activeNotePath: string | null, ready: boolean, showNote: () => void): void {
  const seenPathRef = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (!ready) return
    const seenPath = seenPathRef.current
    seenPathRef.current = activeNotePath
    if (seenPath !== undefined && activeNotePath && seenPath !== activeNotePath) showNote()
  }, [activeNotePath, ready, showNote])
}

/** Back on the list, the hidden editor lets go of focus, so the phone keyboard closes. */
function useBlurHiddenEditor(listShown: boolean): void {
  useEffect(() => {
    if (!listShown) return
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused.closest('.app__editor')) focused.blur()
  }, [listShown])
}

/** With a note on the screen the list is a step back again, not what a reload starts with (TOL-637). */
function useNoteReplacesAskedList(noteShown: boolean): void {
  useEffect(() => {
    if (noteShown) setSharedListOpen(false)
  }, [noteShown])
}

/** Marks the page before it paints, so the phone never shows the three panes first. */
function usePhonePaneAttribute(pane: PhonePane | null): void {
  useLayoutEffect(() => {
    if (!pane) return
    const root = document.documentElement
    root.setAttribute(PHONE_PANE_ATTRIBUTE, pane)
    return () => { root.removeAttribute(PHONE_PANE_ATTRIBUTE) }
  }, [pane])
}

function usePublishedControls(stack: PhoneNoteStack): void {
  const { active, pane, backToList, showNavigation, showList, showNote } = stack
  useLayoutEffect(() => {
    if (!active) return
    publishPhoneNoteStack({ active, pane, backToList, showNavigation, showList, showNote })
    return () => { publishPhoneNoteStack(null) }
  }, [active, pane, backToList, showNavigation, showList, showNote])
}

function noteListPaneFor(active: boolean, shown: boolean, show: (shown: boolean) => void): NoteListPane | undefined {
  return active ? { shown, show } : undefined
}

/**
 * The list while no note is open. A public link opens one note, with no list behind it, and a
 * guest's note that is gone says so in its own place (TOL-637).
 */
function visiblePhonePane(pane: PhonePane, activeNotePath: string | null): PhonePane {
  if (isPublicLinkPage()) return 'note'
  const withoutNote = pane === 'note' && !activeNotePath
  return withoutNote && !getSharedNotesReader() ? 'list' : pane
}

/** The list, unless the URL names a note; a guest who asked for their list came by such a URL too (TOL-637). */
function firstPhonePane(initialRoute: WebRoute | null): PhonePane {
  const cameForList = getSharedNotesReader() === 'guest' && isSharedListOpen()
  return initialRoute?.note && !cameForList ? 'note' : 'list'
}

function usePhonePaneControls(initialRoute: WebRoute | null) {
  const [pane, setPane] = useState<PhonePane>(() => firstPhonePane(initialRoute))
  const showNote = useCallback(() => { setPane('note') }, [])
  const showNavigation = useCallback(() => { setPane('navigation') }, [])
  const showList = useCallback(() => { setPane('list') }, [])
  const backToList = useCallback(() => {
    if (enteredFromNoteList()) window.history.back()
    else setPane('list')
  }, [])
  return { pane, setPane, showNote, showNavigation, showList, backToList }
}

/**
 * Phone-width web layout: the list comes first, unless the opening URL names a note. The
 * restored last note stays open behind the list so tapping it is instant. Back, in the app or
 * the browser, returns to the list through the history entry the list pushed.
 */
export function usePhoneNoteStack({ activeNotePath, enabled, initialRoute, ready }: PhoneNoteStackOptions): {
  noteListPane: NoteListPane | undefined
  stack: PhoneNoteStack
} {
  const active = usePhoneLayout(enabled)
  const { pane, setPane, showNote, showNavigation, showList, backToList } = usePhonePaneControls(initialRoute)
  useShowOpenedNote(activeNotePath, enabled && ready, showNote)
  useKeyboardAwareViewport(active)

  const stack: PhoneNoteStack = { active, pane: visiblePhonePane(pane, activeNotePath), backToList, showNavigation, showList, showNote }
  useBlurHiddenEditor(active && stack.pane !== 'note')
  useNoteReplacesAskedList(active && stack.pane === 'note')
  usePhonePaneAttribute(active ? stack.pane : null)
  usePublishedControls(stack)
  const hasList = active && !isPublicLinkPage()
  return { noteListPane: noteListPaneFor(hasList, pane === 'list', (isShown) => setPane(isShown ? 'list' : 'note')), stack }
}
