import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { mobileFileKindForPath } from './localVaultFileKinds'
import { buildLocalVaultWorkspaceSnapshot } from './localVaultSnapshot'
import { convertBaseExpression } from './mobileObsidianBaseExpressions'
import { mobileObsidianBasesEnabled, parseMobileObsidianBaseFile } from './mobileObsidianBases'
import { evaluateMobileSavedView } from './mobileSavedViews'
import { note } from './mobileSavedViewsTestFixtures'
import { createMobileView, deleteMobileView, moveMobileView, updateMobileView } from './mobileWorkspaceViewEdits'

const fixtures = new URL('../../../../src-tauri/src/vault/base_fixtures/', import.meta.url)

function fixture(name: string) {
  return readFileSync(new URL(`${name}.base`, fixtures), 'utf8')
}

const testNotes = [
  note({
    id: 'alpha',
    tags: ['project', 'active'],
    status: 'active',
    modifiedAt: 10,
    properties: [{ key: 'due', label: 'Due', value: '2025-01-10' }]
  }),
  note({
    id: 'beta',
    tags: ['project'],
    status: 'done',
    modifiedAt: 20,
    properties: [{ key: 'due', label: 'Due', value: '2026-06-01' }]
  }),
  note({ id: 'gamma', tags: ['writing'], status: 'draft', modifiedAt: 30 }),
  note({
    id: 'delta',
    tags: [],
    status: 'active',
    modifiedAt: 40,
    properties: [{ key: 'due', label: 'Due', value: '2025-03-01' }]
  }),
  note({
    id: 'epsilon',
    tags: ['writing'],
    status: 'done',
    modifiedAt: 50,
    properties: [{ key: 'due', label: 'Due', value: '2025-09-01' }]
  })
]

describe('mobile Obsidian Bases reader', () => {
  it('reverses date comparisons when the literal is on the left', () => {
    expect(convertBaseExpression('date("2025-01-01") < due', () => undefined)).toEqual({
      field: 'due',
      op: 'after',
      value: '2025-01-01'
    })
    expect(convertBaseExpression('date("2025-01-01") > due', () => undefined)).toEqual({
      field: 'due',
      op: 'before',
      value: '2025-01-01'
    })
  })

  it('keeps the flag off unless the local QA override is explicitly enabled', () => {
    expect(mobileObsidianBasesEnabled(null)).toBe(false)
    expect(mobileObsidianBasesEnabled({ getItem: () => null })).toBe(false)
    expect(mobileObsidianBasesEnabled({ getItem: (key) => (key === 'ff_obsidian_bases' ? 'true' : null) })).toBe(true)
  })

  it('reads the shared desktop fixtures into equivalent mobile filters', () => {
    const expected = new Map([
      ['projects', ['alpha', 'beta']],
      ['and', ['alpha']],
      ['or', ['beta', 'gamma', 'epsilon']],
      ['not', ['gamma', 'epsilon']],
      ['equals', ['alpha', 'delta']],
      ['not-equals', ['beta', 'gamma', 'epsilon']],
      ['before', ['alpha', 'delta']],
      ['after', ['beta', 'epsilon']],
      ['contains', ['alpha', 'delta']],
      ['is-empty', ['gamma']],
      ['has-property', ['alpha', 'beta', 'delta', 'epsilon']],
      ['has-tag', ['alpha', 'gamma', 'epsilon']],
      ['negation', ['gamma', 'delta', 'epsilon']],
      ['logical-and', ['alpha']],
      ['logical-or', ['beta', 'epsilon']],
      ['view-filters', ['alpha']]
    ])

    for (const [name, ids] of expected) {
      const view = parseMobileObsidianBaseFile({ content: fixture(name), relativePath: `${name}.base` }, 0, true)
      expect(view?.warnings, name).toEqual([])
      const parsed = required(view, `expected ${name} fixture to parse`)
      expect(
        evaluateMobileSavedView(parsed, testNotes)
          .map((entry) => entry.id)
          .sort(),
        name
      ).toEqual([...ids].sort())
    }
  })

  it('maps Bases ordering, sorting, and Tolaria presentation keys', () => {
    const projects = parseMobileObsidianBaseFile(
      { content: fixture('projects'), relativePath: 'projects.base' },
      0,
      true
    )
    expect(projects?.definition).toMatchObject({
      name: 'projects',
      sort: 'modified:desc',
      listPropertiesDisplay: ['status', 'due']
    })
    const parsedProjects = required(projects, 'expected projects fixture to parse')
    expect(evaluateMobileSavedView(parsedProjects, testNotes).map((entry) => entry.id)).toEqual(['beta', 'alpha'])

    const board = parseMobileObsidianBaseFile({ content: fixture('tolaria-keys'), relativePath: 'board.base' }, 0, true)
    const parsedBoard = required(board, 'expected Tolaria keys fixture to parse')
    expect(parsedBoard.definition).toMatchObject({
      name: 'board',
      icon: 'rocket',
      color: 'blue',
      order: 2,
      sort: 'property:priority:asc'
    })
    expect(parsedBoard.definition.presentation).toMatchObject({
      type: 'kanban',
      groupBy: 'status',
      collapsedColumns: ['done']
    })
  })

  it('combines unsupported filters as never-match and exposes warnings without breaking other views', () => {
    const view = parseMobileObsidianBaseFile(
      { content: fixture('unsupported-filter'), relativePath: 'unsupported-filter.base' },
      0,
      true
    )
    expect(view?.warnings).toEqual([{ kind: 'unsupported_filter', expression: 'file.inFolder("Projects")' }])
    const parsedView = required(view, 'expected unsupported filter fixture to parse')
    expect(evaluateMobileSavedView(parsedView, testNotes)).toEqual([])

    const formula = parseMobileObsidianBaseFile(
      { content: fixture('unsupported-formula'), relativePath: 'unsupported-formula.base' },
      0,
      true
    )
    expect(formula?.warnings.map(({ kind }) => kind)).toEqual(['unsupported_formula', 'unsupported_filter'])
    const parsedFormula = required(formula, 'expected unsupported formula fixture to parse')
    expect(evaluateMobileSavedView(parsedFormula, testNotes)).toEqual([])
  })

  it('does not parse hidden files, YAML views, or Bases while the flag is off', () => {
    expect(
      parseMobileObsidianBaseFile({ content: fixture('projects'), relativePath: '.trash/old.base' }, 0, true)
    ).toBeNull()
    expect(
      parseMobileObsidianBaseFile({ content: fixture('projects'), relativePath: 'views/projects.yml' }, 0, true)
    ).toBeNull()
    expect(
      parseMobileObsidianBaseFile({ content: fixture('projects'), relativePath: 'projects.base' }, 0, false)
    ).toBeNull()
  })

  it('keeps nested and non-ASCII Base paths as distinct view identities', () => {
    const content = fixture('projects')
    const first = parseMobileObsidianBaseFile({ content, relativePath: 'Bases/一.base' }, 0, true)
    const second = parseMobileObsidianBaseFile({ content, relativePath: 'Bases/二.base' }, 1, true)
    expect(first?.id).not.toBe(second?.id)
  })

  it('loads Bases only behind the override, keeps their source files non-editable, and keeps view edits read-only', () => {
    const file = {
      absolutePath: '/vault/projects.base',
      content: fixture('projects'),
      createdAt: null,
      modifiedAt: null,
      relativePath: 'projects.base',
      size: fixture('projects').length
    }
    const snapshotFor = (enabled: boolean) => {
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => (key === 'ff_obsidian_bases' && enabled ? 'true' : null)
      })
      return buildLocalVaultWorkspaceSnapshot({ files: [file], vaultLabel: 'Test', vaultPath: '/vault' })
    }

    expect(mobileFileKindForPath('projects.base')).toBe('binary')
    expect(snapshotFor(false).views).toEqual([])
    const snapshot = snapshotFor(true)
    expect(snapshot.views?.map(({ definition }) => definition.name)).toEqual(['projects'])
    const baseView = snapshot.views?.[0]
    const parsedBaseView = required(baseView, 'expected the Base view')
    expect(updateMobileView(snapshot, parsedBaseView.id, parsedBaseView.definition).writes).toEqual([])
    expect(deleteMobileView(snapshot, parsedBaseView.id).writes).toEqual([])
    expect(moveMobileView(snapshot, parsedBaseView.id, 'up').writes).toEqual([])
    expect(
      createMobileView(snapshot, parsedBaseView.definition).writes.every(
        (write) => write.kind !== 'saveView' || !write.path.endsWith('.base')
      )
    ).toBe(true)
    vi.unstubAllGlobals()
  })

  it('keeps YAML views ordered before Bases', () => {
    const snapshot = mixedViewsSnapshot()
    expect(snapshot.views?.map(({ filename }) => filename)).toEqual(['daily.yml', 'projects.base'])
    vi.unstubAllGlobals()
  })

  it('keeps YAML Views editable while Base edits stay read-only', () => {
    const snapshot = mixedViewsSnapshot()
    const daily = snapshot.views?.find(({ filename }) => filename === 'daily.yml')
    const parsedDaily = required(daily, 'expected the YAML view')
    expect(
      updateMobileView(snapshot, parsedDaily.id, { ...parsedDaily.definition, name: 'Updated' }).writes
    ).toMatchObject([{ kind: 'saveView', path: 'views/daily.yml' }])
    vi.unstubAllGlobals()
  })

  it('reorders and deletes YAML Views without moving or writing Bases', () => {
    const snapshot = mixedViewsSnapshot()
    const views = snapshot.views ?? []
    const base = views.find(({ filename }) => filename.endsWith('.base'))
    const daily = views.find(({ filename }) => filename === 'daily.yml')
    const parsedBase = required(base, 'expected the Base view')
    const parsedDaily = required(daily, 'expected the YAML view')
    expect(moveMobileView(snapshot, parsedDaily.id, 'up').snapshot.views?.at(-1)?.id).toBe(parsedBase.id)
    expect(deleteMobileView(snapshot, parsedDaily.id).snapshot.views?.at(-1)?.id).toBe(parsedBase.id)
    vi.unstubAllGlobals()
  })

  it('shows a warning icon on a view with unsupported Base filters', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'ff_obsidian_bases' ? 'true' : null) })
    const source = fixture('unsupported-filter')
    const snapshot = buildLocalVaultWorkspaceSnapshot({
      files: [
        {
          absolutePath: '/vault/unsupported-filter.base',
          content: source,
          createdAt: null,
          modifiedAt: null,
          relativePath: 'unsupported-filter.base',
          size: source.length
        }
      ],
      vaultLabel: 'Test',
      vaultPath: '/vault'
    })
    expect(snapshot.sidebarSections.find(({ id }) => id === 'views')?.items?.[0]?.icon).toBe('warning')
    vi.unstubAllGlobals()
  })
})

function mixedViewsSnapshot() {
  vi.stubGlobal('localStorage', { getItem: () => 'true' })
  const content = fixture('projects')
  return buildLocalVaultWorkspaceSnapshot({
    files: [
      {
        absolutePath: '/vault/projects.base',
        content,
        createdAt: null,
        modifiedAt: null,
        relativePath: 'projects.base',
        size: content.length
      },
      {
        absolutePath: '/vault/views/daily.yml',
        content: `name: Daily\nfilters:\n  all: []\n`,
        createdAt: null,
        modifiedAt: null,
        relativePath: 'views/daily.yml',
        size: 31
      }
    ],
    vaultLabel: 'Test',
    vaultPath: '/vault'
  })
}

function required<T>(value: T | null | undefined, message: string): T {
  if (value == null) throw new Error(message)
  return value
}
