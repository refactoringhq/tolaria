import { describe, expect, it, vi } from 'vitest'
import { buildTypeCommands, extractVaultTypes, pluralizeType } from './useCommandRegistry'

describe('pluralizeType', () => {
  it('pluralizes regular types', () => {
    expect(pluralizeType('Project')).toBe('Projects')
    expect(pluralizeType('Note')).toBe('Notes')
  })

  it('uses overrides for irregular plurals', () => {
    expect(pluralizeType('Person')).toBe('People')
    expect(pluralizeType('Responsibility')).toBe('Responsibilities')
  })

  it('handles sibilant endings', () => {
    expect(pluralizeType('Address')).toBe('Addresses')
  })

  it('leaves names without a Latin letter at the end unchanged', () => {
    expect(pluralizeType('项目')).toBe('项目')
    expect(pluralizeType('プロジェクト')).toBe('プロジェクト')
    expect(pluralizeType('프로젝트')).toBe('프로젝트')
  })

  it('pluralizes Latin names, including accented and mixed-script names', () => {
    expect(pluralizeType('Project')).toBe('Projects')
    expect(pluralizeType('Événement')).toBe('Événements')
    expect(pluralizeType('项目Project')).toBe('项目Projects')
    expect(pluralizeType('Project项目')).toBe('Project项目')
  })
})

describe('extractVaultTypes', () => {
  it('returns default types when no entries', () => {
    expect(extractVaultTypes([])).toEqual(['Event', 'Person', 'Project', 'Note'])
  })

  it.each([
    ['unique types from entries', [
      { path: '/a', title: 'A', isA: 'Project' },
      { path: '/b', title: 'B', isA: 'Project' },
      { path: '/c', title: 'C', isA: 'Event' },
    ], ['Event', 'Project']],
    ['types from Type definition entries', [
      { path: '/book.md', title: 'Book', isA: 'Type' },
    ], ['Book']],
    ['types from both definitions and instances', [
      { path: '/book.md', title: 'Book', isA: 'Type' },
      { path: '/hp.md', title: 'Harry Potter', isA: 'Book' },
      { path: '/person.md', title: 'Person', isA: 'Type' },
    ], ['Book', 'Person']],
  ])('extracts %s', (_what, entries, expected) => {
    expect([...extractVaultTypes(entries as never[])].sort()).toEqual(expected)
  })

  it('deduplicates default types case-insensitively and keeps canonical casing', () => {
    const entries = [
      { path: '/note-type.md', title: 'note', isA: 'Type' },
      { path: '/note-instance.md', title: 'Example', isA: 'Note' },
      { path: '/project-instance.md', title: 'Project Plan', isA: 'project' },
    ] as never[]

    expect(extractVaultTypes(entries)).toEqual(['Note', 'Project'])
  })

  it('omits the legacy Journal type when no Type document defines it', () => {
    const entries = [
      { path: '/2026-03-11.md', title: 'March 11', isA: 'Journal' },
      { path: '/note.md', title: 'General Note', isA: 'Note' },
    ] as never[]

    expect(extractVaultTypes(entries)).toEqual(['Note'])
  })

  it('includes Journal when a real Type document defines it', () => {
    const entries = [
      { path: '/journal.md', title: 'Journal', isA: 'Type' },
      { path: '/2026-03-11.md', title: 'March 11', isA: 'Journal' },
      { path: '/note.md', title: 'General Note', isA: 'Note' },
    ] as never[]

    expect(extractVaultTypes(entries)).toEqual(['Journal', 'Note'])
  })

  it('omits hidden types from extracted command-palette types', () => {
    const entries = [
      { path: '/recipe.md', title: 'Recipe', isA: 'Type', visible: false },
      { path: '/dinner.md', title: 'Dinner', isA: 'Recipe' },
      { path: '/project.md', title: 'Project', isA: 'Type' },
    ] as never[]

    expect(extractVaultTypes(entries)).toEqual(['Project'])
  })
})

describe('buildTypeCommands', () => {
  it('creates new and list commands for each type', () => {
    const onCreateNoteOfType = vi.fn()
    const onSelect = vi.fn()
    const commands = buildTypeCommands(['Project', 'Event'], onCreateNoteOfType, onSelect)
    expect(commands).toHaveLength(4)
    expect(commands[0].id).toBe('new-project')
    expect(commands[1].id).toBe('list-project')
    expect(commands[2].id).toBe('new-event')
    expect(commands[3].id).toBe('list-event')
  })

  it('omits the generic Note create command while keeping navigation for notes', () => {
    const onCreateNoteOfType = vi.fn()
    const onSelect = vi.fn()
    const commands = buildTypeCommands(['Note', 'Project'], onCreateNoteOfType, onSelect)

    expect(commands.map(command => command.id)).toEqual([
      'list-note',
      'new-project',
      'list-project',
    ])
  })
})
