import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VaultChromeOps } from '../lib/vaultBackend/types'
import type { ViewFile } from '../types'
import { baseViewWarningDetails, isReadOnlyView, normalizeBaseViewFiles, withBaseViews } from './baseViews'

const inbox: ViewFile = {
  filename: 'inbox.yml',
  definition: { name: 'Inbox', icon: null, color: null, sort: null, filters: { all: [] } },
}

const rawProjects = {
  filename: 'projects.base',
  definition: {
    name: 'projects',
    filters: { all: [{ field: 'tags', op: 'any_of', value: ['project'] }] },
  },
  warnings: [],
}

const rawBroken = {
  filename: 'Bases/broken.base',
  definition: { name: 'broken', filters: { any: [] } },
  warnings: [
    { kind: 'unsupported_filter', expression: 'file.inFolder("Projects")' },
    { kind: 'something_else', expression: 'ignored' },
    'not a warning',
  ],
}

function chrome(listBaseViews = vi.fn().mockResolvedValue([rawProjects, rawBroken])): VaultChromeOps {
  return { listFolders: vi.fn(), listViews: vi.fn(), listBaseViews }
}

afterEach(() => {
  localStorage.removeItem('ff_obsidian_bases')
})

describe('withBaseViews', () => {
  it('adds no View and reads no .base file while the flag is off', async () => {
    const ops = chrome()

    await expect(withBaseViews(ops, [inbox])).resolves.toEqual([inbox])
    expect(ops.listBaseViews).not.toHaveBeenCalled()
  })

  it('lists .base Views after the YAML Views when the flag is on', async () => {
    localStorage.setItem('ff_obsidian_bases', 'true')

    const views = await withBaseViews(chrome(), [inbox])

    expect(views.map((view) => view.filename)).toEqual(['inbox.yml', 'projects.base', 'Bases/broken.base'])
    expect(views[0]).toBe(inbox)
    expect(views[1]).toMatchObject({ source: 'base', warnings: [], definition: { name: 'projects' } })
    expect(views[2].warnings).toEqual([{ kind: 'unsupported_filter', expression: 'file.inFolder("Projects")' }])
  })

  it('keeps the YAML Views when reading .base files fails', async () => {
    localStorage.setItem('ff_obsidian_bases', 'true')

    await expect(withBaseViews(chrome(vi.fn().mockRejectedValue(new Error('boom'))), [inbox])).resolves.toEqual([inbox])
  })

  it('keeps the YAML Views on backends without a .base reader', async () => {
    localStorage.setItem('ff_obsidian_bases', 'true')

    await expect(withBaseViews({ listFolders: vi.fn(), listViews: vi.fn() }, [inbox])).resolves.toEqual([inbox])
  })
})

describe('base View helpers', () => {
  it('treats only .base Views as read-only', () => {
    expect(isReadOnlyView({ filename: 'projects.base' })).toBe(true)
    expect(isReadOnlyView({ filename: 'Bases/Reading.BASE' })).toBe(true)
    expect(isReadOnlyView(inbox)).toBe(false)
  })

  it('drops malformed payloads and non-.base filenames', () => {
    expect(normalizeBaseViewFiles(null)).toEqual([])
    expect(normalizeBaseViewFiles([{ filename: 'sneaky.yml', definition: { name: 'x', filters: { all: [] } } }])).toEqual([])
    expect(normalizeBaseViewFiles([{ ...rawProjects, warnings: 'nope' }])[0].warnings).toEqual([])
  })

  it('describes warnings for the sidebar', () => {
    expect(baseViewWarningDetails(inbox)).toBeNull()
    expect(baseViewWarningDetails({ warnings: [] })).toBeNull()
    expect(baseViewWarningDetails({
      warnings: [
        { kind: 'unsupported_formula', expression: 'days: due - today()' },
        { kind: 'unsupported_filter', expression: 'formula.days > 3' },
      ],
    })).toBe('days: due - today(); formula.days > 3')
  })
})
