import {
  useState, useMemo, useEffect, useCallback, useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import type { VaultEntry } from '../../types'
import type { ContextMenuPoint } from '../contextMenuPosition'
import { APP_STORAGE_KEYS, LEGACY_APP_STORAGE_KEYS, getAppStorageItem } from '../../constants/appStorage'
import { buildTypeEntryMap } from '../../utils/typeColors'
import { countAllNotesByFilter } from '../../utils/noteListHelpers'
import { buildDynamicSections, sortSections } from '../../utils/sidebarSections'
import type { AllNotesFileVisibility } from '../../utils/allNotesFileVisibility'
import { buildTypeVisibilityLookup, isTypeSectionVisible } from '../../utils/typeVisibility'

export type SidebarGroupKey = 'favorites' | 'views' | 'sections' | 'folders'

interface SidebarInlineRenameInputOptions {
  initialValue: string
  onCancel: () => void
  onSubmit: (value: string) => Promise<boolean> | boolean | undefined
  selectTextOnFocus?: boolean
}

const KEYBOARD_MENU_FALLBACK: ContextMenuPoint = { x: 20, y: 100 }

export function getElementMenuPosition(
  element: HTMLElement | null,
  fallback: ContextMenuPoint = KEYBOARD_MENU_FALLBACK,
): ContextMenuPoint {
  const bounds = element?.getBoundingClientRect()
  if (!bounds) return fallback
  return { x: bounds.left + 16, y: bounds.top + bounds.height }
}

export function useSidebarInlineRenameInput({
  initialValue,
  onCancel,
  onSubmit,
  selectTextOnFocus = true,
}: SidebarInlineRenameInputOptions) {
  const [value, setValue] = useState(initialValue)
  const inputRef = useRef<HTMLInputElement>(null)
  const submittingRef = useRef(false)

  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.focus()
    if (selectTextOnFocus) input.select()
  }, [selectTextOnFocus])

  const submitValue = useCallback(async () => {
    if (submittingRef.current) return false
    submittingRef.current = true
    try {
      return await onSubmit(value)
    } finally {
      submittingRef.current = false
    }
  }, [onSubmit, value])

  const handleKeyDown = useCallback((event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      void submitValue()
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
  }, [onCancel, submitValue])

  return {
    handleKeyDown,
    inputRef,
    setValue,
    submitValue,
    value,
  }
}

export function useSidebarSections(entries: VaultEntry[], pluralizeTypeLabels = true) {
  const typeEntryMap = useMemo(() => buildTypeEntryMap(entries), [entries])
  const typeVisibility = useMemo(() => buildTypeVisibilityLookup(entries), [entries])
  const allSectionGroups = useMemo(() => {
    const sections = buildDynamicSections(entries, typeEntryMap, pluralizeTypeLabels)
    return sortSections(sections, typeEntryMap)
  }, [entries, pluralizeTypeLabels, typeEntryMap])
  const visibleSections = useMemo(
    () => allSectionGroups.filter((group) => isTypeSectionVisible(entries, group.type, typeVisibility)),
    [allSectionGroups, entries, typeVisibility],
  )
  const sectionIds = useMemo(() => visibleSections.map((group) => group.type), [visibleSections])
  return { typeEntryMap, typeVisibility, allSectionGroups, visibleSections, sectionIds }
}

function loadCollapsedState(): Record<SidebarGroupKey, boolean> {
  try {
    const raw = getAppStorageItem('sidebarCollapsed')
    if (raw) return JSON.parse(raw)
  } catch {
    // Ignore localStorage failures and fall back to defaults.
  }
  return { favorites: false, views: false, sections: false, folders: false }
}

export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState<Record<SidebarGroupKey, boolean>>(loadCollapsedState)

  const toggle = useCallback((key: SidebarGroupKey) => {
    setCollapsed((prev) => {
      const next = { ...prev }
      Reflect.set(next, key, !(Reflect.get(prev, key) as boolean))
      localStorage.setItem(APP_STORAGE_KEYS.sidebarCollapsed, JSON.stringify(next))
      localStorage.removeItem(LEGACY_APP_STORAGE_KEYS.sidebarCollapsed)
      return next
    })
  }, [])

  return { collapsed, toggle }
}

export function useEntryCounts(
  entries: VaultEntry[],
  allNotesFileVisibility?: AllNotesFileVisibility,
) {
  return useMemo(() => {
    const counts = countAllNotesByFilter(entries, allNotesFileVisibility)
    return { activeCount: counts.open, archivedCount: counts.archived }
  }, [allNotesFileVisibility, entries])
}

export function computeReorder(sectionIds: string[], activeId: string, overId: string): string[] | null {
  const oldIndex = sectionIds.indexOf(activeId)
  const newIndex = sectionIds.indexOf(overId)
  if (oldIndex === -1 || newIndex === -1) return null
  const reordered = [...sectionIds]
  reordered.splice(oldIndex, 1)
  reordered.splice(newIndex, 0, activeId)
  return reordered
}

type CustomizeProp = 'icon' | 'color'
type CustomizeTypeHandler = (typeName: string, icon: string, color: string) => void
/** The property being customized and its new value. */
type CustomizationChange = [prop: CustomizeProp, value: string]

function buildCustomizeArgs(typeEntry: Partial<VaultEntry>, [prop, value]: CustomizationChange): [string, string] {
  return [
    prop === 'icon' ? value : (typeEntry.icon ?? 'file-text'),
    prop === 'color' ? value : (typeEntry.color ?? 'blue'),
  ]
}

export function applyCustomization(
  target: string | null,
  typeEntryMap: Record<string, VaultEntry>,
  onCustomizeType: CustomizeTypeHandler | undefined,
  ...change: CustomizationChange
): void {
  if (!target || !onCustomizeType) return
  const typeEntry = Reflect.get(typeEntryMap, target) as VaultEntry | undefined
  const [icon, color] = buildCustomizeArgs(typeEntry ?? {}, change)
  onCustomizeType(target, icon, color)
}
