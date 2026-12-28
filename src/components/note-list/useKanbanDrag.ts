import { useCallback, useState } from 'react'
import {
  closestCenter,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import type { VaultEntry } from '../../types'
import { commitOptimisticDrop, useDroppedHighlight, usePendingValues } from './optimisticDrop'
import {
  type ColumnValue,
  columnFromId,
  groupValueFor,
  isCardId,
  moveColumn,
  type PendingMoves,
  type PropertyName,
  settlePendingMoves,
} from './kanbanModel'

const KEYBOARD_CODES = { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] }

export type KanbanActiveItem = { kind: 'card'; entry: VaultEntry; origin: ColumnValue } | { kind: 'column'; group: ColumnValue } | null
type SetPendingMoves = import('./optimisticDrop').SetPendingValues<ColumnValue>

interface KanbanDragOptions {
  groupBy: PropertyName
  columns: ColumnValue[]
  pending: PendingMoves
  setPending: SetPendingMoves
  onMove?: (entry: VaultEntry, value: ColumnValue | null) => void
  onColumnOrderChange: (order: ColumnValue[]) => void
}

/** Prefer the column under the pointer; fall back to the nearest column for keyboard drags. */
export const kanbanCollisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  return hits.length > 0 ? hits : closestCenter(args)
}

export function useKanbanSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: KEYBOARD_CODES }),
  )
}

/** Optimistic column for dropped cards until the vault entry reports the written value. */
export function usePendingMoves(entries: VaultEntry[], groupBy: PropertyName) {
  return usePendingValues<ColumnValue>(entries, groupBy, (pending, currentEntries) => settlePendingMoves(pending as PendingMoves, currentEntries, groupBy))
}

function activeItemFor(event: DragStartEvent, groupBy: PropertyName, pending: PendingMoves): KanbanActiveItem {
  const entry = event.active.data.current?.entry as VaultEntry | undefined
  if (isCardId(event.active.id) && entry) {
    return { kind: 'card', entry, origin: pending.get(entry.path) ?? groupValueFor(entry, groupBy) }
  }
  const group = columnFromId(event.active.id)
  return group === undefined ? null : { kind: 'column', group }
}

function useCardDrop({ setPending, onMove }: Pick<KanbanDragOptions, 'setPending' | 'onMove'>) {
  const [droppedPath, setDroppedPath] = useDroppedHighlight()
  const dropCard = useCallback((entry: VaultEntry, origin: ColumnValue, target: ColumnValue) => {
    if (!onMove || target === origin) return
    setDroppedPath(entry.path)
    commitOptimisticDrop({ path: entry.path, value: target, setPending, equals: Object.is, write: () => onMove(entry, target || null) })
  }, [onMove, setDroppedPath, setPending])
  return { droppedPath, dropCard }
}

function isCrossColumnDrop(active: KanbanActiveItem, overGroup: ColumnValue | undefined): boolean {
  if (active?.kind !== 'card' || overGroup === undefined) return false
  return overGroup !== active.origin
}

export function useKanbanDrag({ groupBy, columns, pending, setPending, onMove, onColumnOrderChange }: KanbanDragOptions) {
  const [active, setActive] = useState<KanbanActiveItem>(null)
  const [overGroup, setOverGroup] = useState<ColumnValue | undefined>(undefined)
  const { droppedPath, dropCard } = useCardDrop({ setPending, onMove })
  const reset = useCallback(() => {
    setActive(null)
    setOverGroup(undefined)
  }, [])
  const onDragStart = useCallback((event: DragStartEvent) => setActive(activeItemFor(event, groupBy, pending)), [groupBy, pending])
  const onDragOver = useCallback((event: DragOverEvent) => setOverGroup(columnFromId(event.over?.id)), [])
  const onDragEnd = useCallback((event: DragEndEvent) => {
    const target = columnFromId(event.over?.id)
    reset()
    if (!active || target === undefined) return
    if (active.kind === 'card') dropCard(active.entry, active.origin, target)
    else onColumnOrderChange(moveColumn(columns, active.group, target))
  }, [active, columns, dropCard, onColumnOrderChange, reset])
  return {
    active,
    overGroup,
    droppedPath,
    crossColumnDrop: isCrossColumnDrop(active, overGroup),
    onDragStart,
    onDragOver,
    onDragEnd,
    onDragCancel: reset,
  }
}
