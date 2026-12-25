import { useEffect, useEffectEvent } from 'react'
import { clearDraggedNotePath, readDraggedNotePath } from '../utils/noteDragDrop'

const NOTE_DROP_TARGET_SELECTOR = '[data-note-drop-type], [data-note-drop-folder]'
const NOTE_DROP_STATE_ATTRIBUTE = 'data-note-drop-state'

type NoteDropMutation = (notePath: string, destination: string) => Promise<unknown> | unknown

interface SidebarNoteDropTargetsInput {
  canDropNoteOnType: (notePath: string, type: string) => boolean
  canDropNoteOnFolder: (notePath: string, folderPath: string) => boolean
  changeNoteType: NoteDropMutation
  moveNoteToFolder: NoteDropMutation
}

type NoteDropDestination = {
  element: HTMLElement
  kind: 'type' | 'folder'
  value: string
}

function dropTargetFromEvent(event: DragEvent): HTMLElement | null {
  if (!(event.target instanceof Element)) return null
  return event.target.closest<HTMLElement>(NOTE_DROP_TARGET_SELECTOR)
}

function destinationForElement(element: HTMLElement | null): NoteDropDestination | null {
  if (!element) return null
  const type = element.dataset.noteDropType
  if (type !== undefined) return { element, kind: 'type', value: type }
  const folder = element.dataset.noteDropFolder
  if (folder !== undefined) return { element, kind: 'folder', value: folder }
  return null
}

function canAcceptDestination(
  options: SidebarNoteDropTargetsInput,
  notePath: string,
  destination: NoteDropDestination,
): boolean {
  return destination.kind === 'type'
    ? options.canDropNoteOnType(notePath, destination.value)
    : options.canDropNoteOnFolder(notePath, destination.value)
}

function runDestinationMutation(
  options: SidebarNoteDropTargetsInput,
  notePath: string,
  destination: NoteDropDestination,
): void {
  const mutation = destination.kind === 'type' ? options.changeNoteType : options.moveNoteToFolder
  void Promise.resolve(mutation(notePath, destination.value)).catch(() => {})
}

function stopHandledDrop(event: DragEvent): void {
  event.preventDefault()
  event.stopPropagation()
  event.stopImmediatePropagation()
}

interface NoteDropCallbacks {
  canAccept: (notePath: string, destination: NoteDropDestination) => boolean
  runMutation: (notePath: string, destination: NoteDropDestination) => void
}

interface NoteDropState {
  activeTarget: HTMLElement | null
}

interface NoteDropContext extends NoteDropCallbacks {
  state: NoteDropState
}

interface ResolvedNoteDrop {
  notePath: string | null
  destination: NoteDropDestination | null
  valid: boolean
}

type NoteDropEventType = 'dragenter' | 'dragover' | 'dragleave' | 'drop' | 'dragend'
type NoteDropListener = [NoteDropEventType, (event: DragEvent) => void]

function setActiveTarget(state: NoteDropState, nextTarget: HTMLElement | null): void {
  if (state.activeTarget === nextTarget) return
  state.activeTarget?.removeAttribute(NOTE_DROP_STATE_ATTRIBUTE)
  state.activeTarget = nextTarget
  state.activeTarget?.setAttribute(NOTE_DROP_STATE_ATTRIBUTE, 'valid')
}

function setDropEffect(event: DragEvent, dropEffect: DataTransfer['dropEffect']): void {
  if (event.dataTransfer) event.dataTransfer.dropEffect = dropEffect
}

function resolveNoteDrop(context: NoteDropContext, event: DragEvent): ResolvedNoteDrop {
  const notePath = readDraggedNotePath(event.dataTransfer)
  const destination = destinationForElement(dropTargetFromEvent(event))
  const valid = !!notePath && !!destination && context.canAccept(notePath, destination)
  return { notePath, destination, valid }
}

function updateDropTarget(context: NoteDropContext, event: DragEvent): void {
  const { destination, valid } = resolveNoteDrop(context, event)
  setActiveTarget(context.state, valid && destination ? destination.element : null)
  if (!valid) {
    setDropEffect(event, 'none')
    return
  }
  event.preventDefault()
  setDropEffect(event, 'move')
}

function relatedDropTarget(event: DragEvent): HTMLElement | null {
  return event.relatedTarget instanceof Element
    ? event.relatedTarget.closest<HTMLElement>(NOTE_DROP_TARGET_SELECTOR)
    : null
}

function handleNoteDragLeave(state: NoteDropState, event: DragEvent): void {
  if (!state.activeTarget) return
  if (!event.relatedTarget) return
  if (relatedDropTarget(event) === state.activeTarget) return
  setActiveTarget(state, null)
}

function endNoteDrag(state: NoteDropState): void {
  setActiveTarget(state, null)
  clearDraggedNotePath()
}

function handleNoteDrop(context: NoteDropContext, event: DragEvent): void {
  const { notePath, destination, valid } = resolveNoteDrop(context, event)
  endNoteDrag(context.state)
  if (!notePath || !destination) return
  stopHandledDrop(event)
  if (!valid) return
  context.runMutation(notePath, destination)
}

function noteDropListeners(context: NoteDropContext): NoteDropListener[] {
  const updateTarget = (event: DragEvent) => updateDropTarget(context, event)
  return [
    ['dragenter', updateTarget],
    ['dragover', updateTarget],
    ['dragleave', (event) => handleNoteDragLeave(context.state, event)],
    ['drop', (event) => handleNoteDrop(context, event)],
    ['dragend', () => endNoteDrag(context.state)],
  ]
}

function subscribeNoteDropTargets(callbacks: NoteDropCallbacks): () => void {
  const context: NoteDropContext = { ...callbacks, state: { activeTarget: null } }
  const listeners = noteDropListeners(context)
  for (const [type, listener] of listeners) {
    document.addEventListener(type, listener, true)
  }
  return () => {
    for (const [type, listener] of listeners) {
      document.removeEventListener(type, listener, true)
    }
    endNoteDrag(context.state)
  }
}

export function useSidebarNoteDropTargets(options: SidebarNoteDropTargetsInput): void {
  const canAccept = useEffectEvent((notePath: string, destination: NoteDropDestination) =>
    canAcceptDestination(options, notePath, destination),
  )
  const runMutation = useEffectEvent((notePath: string, destination: NoteDropDestination) =>
    runDestinationMutation(options, notePath, destination),
  )

  useEffect(() => subscribeNoteDropTargets({
    canAccept: (notePath, destination) => canAccept(notePath, destination),
    runMutation: (notePath, destination) => runMutation(notePath, destination),
  }), [])
}
