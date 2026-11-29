import type {
  CSSProperties,
  DragEventHandler,
  MouseEvent as ReactMouseEvent,
  MouseEventHandler,
} from 'react'
import { cn } from '@/lib/utils'
import type { NoteStatus, VaultEntry } from '../../types'
import { filePreviewKind, type FilePreviewKind } from '../../utils/filePreview'
import { writeNoteDragData } from '../../utils/noteDragDrop'
import { getTypeColor, getTypeLightColor } from '../../utils/typeColors'

type NoteItemVisualState = {
  isUnavailableBinary: boolean
  isSelected: boolean
  isMultiSelected: boolean
  isHighlighted: boolean
}

type NoteItemRowState = 'binary' | 'multiSelected' | 'selected' | 'highlighted' | 'default'

export type NoteItemSurfaceProps = {
  className: string
  draggable: boolean
  style: CSSProperties
  onClick: MouseEventHandler<HTMLDivElement>
  onContextMenu?: MouseEventHandler<HTMLDivElement>
  onDragStart?: DragEventHandler<HTMLDivElement>
  onMouseEnter?: () => void
  title?: string
  testId?: string
}

const NOTE_ITEM_BASE_CLASS_NAME =
  'relative w-full border-0 border-b border-[var(--border)] bg-transparent p-0 text-left transition-colors'
const BINARY_NOTE_STYLE: CSSProperties = { padding: '14px 16px' }
const NOTE_ITEM_ROW_CLASS_NAMES: Record<NoteItemRowState, string> = {
  binary: 'cursor-default opacity-50',
  multiSelected: 'cursor-pointer',
  selected: 'cursor-pointer border-l-[3px]',
  highlighted: 'cursor-pointer bg-muted hover:bg-muted',
  default: 'cursor-pointer hover:bg-muted',
}

function resolveNoteItemRowState({
  isUnavailableBinary,
  isSelected,
  isMultiSelected,
  isHighlighted,
}: NoteItemVisualState): NoteItemRowState {
  if (isUnavailableBinary) return 'binary'
  if (isMultiSelected) return 'multiSelected'
  if (isSelected) return 'selected'
  if (isHighlighted) return 'highlighted'
  return 'default'
}

function noteItemClassName(state: NoteItemVisualState) {
  return cn(NOTE_ITEM_BASE_CLASS_NAME, NOTE_ITEM_ROW_CLASS_NAMES[resolveNoteItemRowState(state)])
}

function noteItemStyle(
  isSelected: boolean,
  isMultiSelected: boolean,
  typeColor: string,
  typeLightColor: string,
): CSSProperties {
  const base: CSSProperties = {
    padding: isSelected && !isMultiSelected ? '14px 16px 14px 13px' : '14px 16px',
  }
  if (isMultiSelected) base.backgroundColor = 'var(--state-selected)'
  else if (isSelected) {
    base.borderLeftColor = typeColor
    base.backgroundColor = typeLightColor
  }
  return base
}

export function resolveDisplayProps(
  entry: VaultEntry,
  typeEntryMap: Record<string, VaultEntry>,
  displayPropsOverride?: string[] | null,
): string[] {
  if (displayPropsOverride && displayPropsOverride.length > 0) return displayPropsOverride
  return typeEntryMap[entry.isA ?? '']?.listPropertiesDisplay ?? []
}

export type NoteItemProps = {
  entry: VaultEntry
  isSelected: boolean
  isMultiSelected?: boolean
  isHighlighted?: boolean
  noteStatus?: NoteStatus
  /** When set, renders in Changes-view style: filename + change type icon */
  changeStatus?: 'modified' | 'added' | 'deleted' | 'untracked' | 'renamed'
  typeEntryMap: Record<string, VaultEntry>
  allEntries?: VaultEntry[]
  displayPropsOverride?: string[] | null
  onClickNote: (entry: VaultEntry, e: ReactMouseEvent) => void
  onPrefetch?: (entry: VaultEntry) => void
  onContextMenu?: (entry: VaultEntry, e: ReactMouseEvent) => void
}

function createNoteItemClickHandler(
  entry: VaultEntry,
  isUnavailableBinary: boolean,
  onClickNote: NoteItemProps['onClickNote'],
) {
  const isPropertyChipTarget = (event: ReactMouseEvent) =>
    event.target instanceof Element && event.target.closest('[data-property-chip="true"]') !== null

  if (isUnavailableBinary) {
    return (event: ReactMouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  return (event: ReactMouseEvent) => {
    if (isPropertyChipTarget(event)) return
    onClickNote(entry, event)
  }
}

function resolveNoteItemSurfaceStyle({
  isUnavailableBinary,
  isSelected,
  isMultiSelected,
  typeColor,
  typeLightColor,
}: Pick<NoteItemVisualState, 'isUnavailableBinary' | 'isSelected' | 'isMultiSelected'> & {
  typeColor: string
  typeLightColor: string
}) {
  if (isUnavailableBinary) return BINARY_NOTE_STYLE
  return noteItemStyle(isSelected, isMultiSelected, typeColor, typeLightColor)
}

function resolveNoteItemTestId({
  isMultiSelected,
  previewKind,
  isUnavailableBinary,
}: Pick<NoteItemVisualState, 'isMultiSelected' | 'isUnavailableBinary'> & {
  previewKind: FilePreviewKind | null
}) {
  if (isMultiSelected) return 'multi-selected-item'
  if (previewKind) return `${previewKind}-file-item`
  return isUnavailableBinary ? 'binary-file-item' : undefined
}

function resolveNoteItemTitle({
  previewKind,
  isUnavailableBinary,
}: Pick<NoteItemVisualState, 'isUnavailableBinary'> & {
  previewKind: FilePreviewKind | null
}) {
  if (previewKind === 'image') return 'Open image preview'
  if (previewKind === 'pdf') return 'Open PDF preview'
  if (previewKind === 'audio') return 'Open audio preview'
  if (previewKind === 'video') return 'Open video preview'
  return isUnavailableBinary ? 'Cannot open this file type' : undefined
}

function isNoteItemDraggable(
  entry: VaultEntry,
  isUnavailableBinary: boolean,
  changeStatus?: NoteItemProps['changeStatus'],
): boolean {
  if (isUnavailableBinary || changeStatus === 'deleted') return false
  return entry.fileKind === undefined || entry.fileKind === 'markdown'
}

function resolveNoteItemPointerHandlers({
  entry,
  draggable,
  onPrefetch,
  onContextMenu,
}: {
  entry: VaultEntry
  draggable: boolean
  onPrefetch?: NoteItemProps['onPrefetch']
  onContextMenu?: NoteItemProps['onContextMenu']
}): Pick<NoteItemSurfaceProps, 'onContextMenu' | 'onDragStart' | 'onMouseEnter'> {
  return {
    onContextMenu: onContextMenu ? (event) => onContextMenu(entry, event) : undefined,
    onDragStart: draggable ? (event) => writeNoteDragData(event.dataTransfer, entry.path) : undefined,
    onMouseEnter: entry.fileKind !== 'binary' && onPrefetch ? () => onPrefetch(entry) : undefined,
  }
}

type NoteItemSurfaceOptions = NoteItemVisualState & {
  entry: VaultEntry
  previewKind: FilePreviewKind | null
  onClickNote: NoteItemProps['onClickNote']
  onPrefetch?: NoteItemProps['onPrefetch']
  onContextMenu?: NoteItemProps['onContextMenu']
  typeColor: string
  typeLightColor: string
  changeStatus?: NoteItemProps['changeStatus']
}

export function resolveNoteItemSurfaceProps(options: NoteItemSurfaceOptions): NoteItemSurfaceProps {
  const {
    entry,
    isUnavailableBinary,
    previewKind,
    isSelected,
    isMultiSelected,
    isHighlighted,
    onClickNote,
    onPrefetch,
    onContextMenu,
    typeColor,
    typeLightColor,
    changeStatus,
  } = options
  const draggable = isNoteItemDraggable(entry, isUnavailableBinary, changeStatus)

  return {
    className: noteItemClassName({
      isUnavailableBinary,
      isSelected,
      isMultiSelected,
      isHighlighted,
    }),
    draggable,
    style: resolveNoteItemSurfaceStyle({
      isUnavailableBinary,
      isSelected,
      isMultiSelected,
      typeColor,
      typeLightColor,
    }),
    onClick: createNoteItemClickHandler(entry, isUnavailableBinary, onClickNote),
    ...resolveNoteItemPointerHandlers({ entry, draggable, onPrefetch, onContextMenu }),
    testId: resolveNoteItemTestId({
      isMultiSelected,
      previewKind,
      isUnavailableBinary,
    }),
    title: resolveNoteItemTitle({ previewKind, isUnavailableBinary }),
  }
}

export function noteItemAppearance(entry: VaultEntry, typeEntryMap: Record<string, VaultEntry>) {
  const isBinary = entry.fileKind === 'binary'
  const previewKind = filePreviewKind(entry)
  const isUnavailableBinary = isBinary && previewKind === null
  const te = typeEntryMap[entry.isA ?? '']
  const typeColor = previewKind !== null
    ? 'var(--accent-blue)'
    : isBinary
      ? 'var(--muted-foreground)'
      : getTypeColor(entry.isA ?? 'Note', te?.color)
  const typeLightColor = getTypeLightColor(entry.isA ?? 'Note', te?.color)
  return { isBinary, previewKind, isUnavailableBinary, typeColor, typeLightColor }
}
