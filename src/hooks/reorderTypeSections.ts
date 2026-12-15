import type { VaultEntry } from '../types'
import { findTypeDefinition } from '../utils/typeDefinitions'
import { translate, type AppLocale } from '../lib/i18n'

interface TypeSectionOrderDeps {
  entries: VaultEntry[]
  locale?: AppLocale
  updateEntry: (path: string, updates: Partial<VaultEntry>) => void
  handleUpdateFrontmatter: (path: string, key: string, value: string | number | boolean | string[]) => Promise<void>
  handleDeleteProperty: (path: string, key: string) => Promise<void>
  setToastMessage: (message: string | null) => void
  createTypeEntry: (typeName: string) => Promise<VaultEntry>
  onFrontmatterPersisted?: () => void
}

interface TypeSectionOrderUpdate {
  entry: VaultEntry
  order: number
}

async function findOrCreateType(deps: TypeSectionOrderDeps, typeName: string): Promise<VaultEntry | null> {
  const existingType = findTypeDefinition({ entries: deps.entries, type: typeName })
  if (existingType) return existingType
  try {
    return await deps.createTypeEntry(typeName)
  } catch {
    return null
  }
}

async function writeTypeSectionOrders(deps: TypeSectionOrderDeps, updates: TypeSectionOrderUpdate[]): Promise<boolean> {
  try {
    const writes = await Promise.allSettled(updates.map(({ entry, order }) =>
      deps.handleUpdateFrontmatter(entry.path, 'order', order)))
    return writes.every((write) => write.status === 'fulfilled')
  } catch {
    return false
  }
}

async function rollbackTypeSectionOrders(deps: TypeSectionOrderDeps, updates: TypeSectionOrderUpdate[]): Promise<void> {
  await Promise.allSettled(updates.map(({ entry }) => entry.order == null
    ? deps.handleDeleteProperty(entry.path, 'order')
    : deps.handleUpdateFrontmatter(entry.path, 'order', entry.order)))
  for (const { entry } of updates) deps.updateEntry(entry.path, { order: entry.order })
}

export async function reorderTypeSections(
  deps: TypeSectionOrderDeps,
  orderedTypes: { typeName: string; order: number }[],
): Promise<void> {
  const updates: TypeSectionOrderUpdate[] = []
  for (const { typeName, order } of orderedTypes) {
    const entry = await findOrCreateType(deps, typeName)
    if (!entry) return
    updates.push({ entry, order })
  }

  for (const { entry, order } of updates) deps.updateEntry(entry.path, { order })
  if (!(await writeTypeSectionOrders(deps, updates))) {
    await rollbackTypeSectionOrders(deps, updates)
    deps.setToastMessage(translate(deps.locale ?? 'en', 'sidebar.reorder.typeFailed'))
    return
  }
  deps.onFrontmatterPersisted?.()
}
