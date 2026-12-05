import { useState, useCallback, useRef } from 'react'
import type { VaultEntry } from '../types'

export interface MultiSelectState {
  selectedPaths: Set<string>
  isMultiSelecting: boolean
  toggle: (path: string) => void
  /** ⌘-click on macOS: the open note joins the selection when the first other note is added. */
  toggleWithActive: (path: string) => void
  selectRange: (toPath: string) => void
  /** Keyboard range selection: grows or shrinks from a fixed anchor, replacing the previous range. */
  extendRange: (fromPath: string, toPath: string) => void
  clear: () => void
  setAnchor: (path: string) => void
  selectAll: () => void
}

function clearSelectedPaths(prev: Set<string>): Set<string> {
  return prev.size === 0 ? prev : new Set()
}

function pathsBetween(entries: VaultEntry[], fromPath: string, toPath: string): string[] {
  const paths = entries.map((entry) => entry.path)
  const fromIndex = paths.indexOf(fromPath)
  const toIndex = paths.indexOf(toPath)
  if (fromIndex === -1 || toIndex === -1) return [toPath]
  return paths.slice(Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex) + 1)
}

export function useMultiSelect(visibleEntries: VaultEntry[], activePath: string | null = null): MultiSelectState {
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set())
  const lastClickedRef = useRef<string | null>(null)

  const toggle = useCallback((path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
    lastClickedRef.current = path
  }, [])

  const toggleWithActive = useCallback((path: string) => {
    const activeIsVisible = visibleEntries.some((entry) => entry.path === activePath)
    if (selectedPaths.size === 0 && activePath && activeIsVisible) {
      setSelectedPaths(new Set([activePath, path]))
      lastClickedRef.current = path
      return
    }
    toggle(path)
  }, [activePath, selectedPaths, toggle, visibleEntries])

  const selectRange = useCallback((toPath: string) => {
    const fromPath = lastClickedRef.current ?? activePath
    if (!fromPath) {
      toggle(toPath)
      return
    }
    const paths = visibleEntries.map((e) => e.path)
    const fromIdx = paths.indexOf(fromPath)
    const toIdx = paths.indexOf(toPath)
    if (fromIdx === -1 || toIdx === -1) {
      toggle(toPath)
      return
    }
    const start = Math.min(fromIdx, toIdx)
    const end = Math.max(fromIdx, toIdx)
    setSelectedPaths((prev) => {
      const next = new Set(prev)
      for (let i = start; i <= end; i++) {
        const path = paths.at(i)
        if (path) next.add(path)
      }
      return next
    })
    lastClickedRef.current = toPath
  }, [visibleEntries, activePath, toggle])

  const extendRange = useCallback((fromPath: string, toPath: string) => {
    if (selectedPaths.size === 0 || !lastClickedRef.current) lastClickedRef.current = fromPath
    setSelectedPaths(new Set(pathsBetween(visibleEntries, lastClickedRef.current, toPath)))
  }, [selectedPaths, visibleEntries])

  const clear = useCallback(() => {
    setSelectedPaths(clearSelectedPaths)
    lastClickedRef.current = null
  }, [])

  const setAnchor = useCallback((path: string) => {
    lastClickedRef.current = path
  }, [])

  const selectAll = useCallback(() => {
    setSelectedPaths(new Set(visibleEntries.map((e) => e.path)))
  }, [visibleEntries])

  return {
    selectedPaths,
    isMultiSelecting: selectedPaths.size > 0,
    toggle,
    toggleWithActive,
    selectRange,
    extendRange,
    clear,
    setAnchor,
    selectAll,
  }
}
