import { useCallback } from 'react'
import type { VaultEntry } from '../types'
import { translate, type AppLocale } from '../lib/i18n'

interface ReorderFavoritesDeps {
  entries: VaultEntry[]
  locale?: AppLocale
  updateEntry: (path: string, updates: Partial<VaultEntry>) => void
  handleUpdateFrontmatter: (path: string, key: string, value: string | number | boolean | string[], options?: { silent?: boolean }) => Promise<void>
  handleDeleteProperty: (path: string, key: string, options?: { silent?: boolean }) => Promise<void>
  setToastMessage: (message: string | null) => void
  onFrontmatterPersisted?: () => void
}

export function useReorderFavoritesAction({
  entries,
  locale,
  updateEntry,
  handleUpdateFrontmatter,
  handleDeleteProperty,
  setToastMessage,
  onFrontmatterPersisted,
}: ReorderFavoritesDeps) {
  return useCallback(async (orderedPaths: string[]) => {
    const updates = orderedPaths.map((path, index) => ({
      path,
      index,
      previousIndex: entries.find((candidate) => candidate.path === path)?.favoriteIndex ?? null,
    }))
    for (const { path, index } of updates) updateEntry(path, { favoriteIndex: index })
    try {
      const writes = await Promise.allSettled(updates.map(({ path, index }) => handleUpdateFrontmatter(path, '_favorite_index', index, { silent: true })))
      if (writes.some((write) => write.status === 'rejected')) throw new Error('Favorite order write failed')
    } catch {
      await Promise.allSettled(updates.map(({ path, previousIndex }) => previousIndex == null
        ? handleDeleteProperty(path, '_favorite_index', { silent: true })
        : handleUpdateFrontmatter(path, '_favorite_index', previousIndex, { silent: true })))
      for (const { path, previousIndex } of updates) updateEntry(path, { favoriteIndex: previousIndex })
      setToastMessage(translate(locale ?? 'en', 'sidebar.reorder.favoritesFailed'))
      return
    }
    onFrontmatterPersisted?.()
  }, [entries, locale, updateEntry, handleUpdateFrontmatter, handleDeleteProperty, setToastMessage, onFrontmatterPersisted])
}
