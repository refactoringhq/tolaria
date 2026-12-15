import { useCallback } from 'react'
import { type AppLocale, translate } from '../lib/i18n'
import type { VaultEntry } from '../types'

interface ReorderFavoritesDeps {
  entries: VaultEntry[]
  locale?: AppLocale
  updateEntry: (path: string, updates: Partial<VaultEntry>) => void
  handleUpdateFrontmatter: (path: string, key: string, value: string | number | boolean | string[], options?: { silent?: boolean }) => Promise<void>
  handleDeleteProperty: (path: string, key: string, options?: { silent?: boolean }) => Promise<void>
  setToastMessage: (message: string | null) => void
  onFrontmatterPersisted?: () => void
}

interface FavoriteOrderUpdate {
  path: string
  index: number
  previousIndex: number | null
}

async function restoreFavoriteOrder(
  updates: FavoriteOrderUpdate[],
  deps: Pick<ReorderFavoritesDeps, 'updateEntry' | 'handleUpdateFrontmatter' | 'handleDeleteProperty'>,
): Promise<boolean> {
  const writes = await Promise.allSettled(updates.map(({ path, previousIndex }) => previousIndex == null
    ? deps.handleDeleteProperty(path, '_favorite_index', { silent: true })
    : deps.handleUpdateFrontmatter(path, '_favorite_index', previousIndex, { silent: true })))
  for (const { path, previousIndex } of updates) deps.updateEntry(path, { favoriteIndex: previousIndex })
  return writes.every((write) => write.status === 'fulfilled')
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
      const updates: FavoriteOrderUpdate[] = orderedPaths.map((path, index) => ({
      path,
      index,
      previousIndex: entries.find((candidate) => candidate.path === path)?.favoriteIndex ?? null,
    }))
    for (const { path, index } of updates) updateEntry(path, { favoriteIndex: index })
    try {
      const writes = await Promise.allSettled(updates.map(({ path, index }) => handleUpdateFrontmatter(path, '_favorite_index', index, { silent: true })))
      if (writes.some((write) => write.status === 'rejected')) throw new Error('Favorite order write failed')
    } catch {
      const rollbackSucceeded = await restoreFavoriteOrder(updates, { updateEntry, handleUpdateFrontmatter, handleDeleteProperty })
      const messageKey = !rollbackSucceeded
        ? 'sidebar.reorder.favoritesRollbackFailed'
        : 'sidebar.reorder.favoritesFailed'
      setToastMessage(translate(locale ?? 'en', messageKey))
      return
    }
    onFrontmatterPersisted?.()
  }, [entries, locale, updateEntry, handleUpdateFrontmatter, handleDeleteProperty, setToastMessage, onFrontmatterPersisted])
}
