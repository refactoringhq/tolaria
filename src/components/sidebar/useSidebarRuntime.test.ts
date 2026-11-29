import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { SidebarSelection, VaultEntry } from '../../types'
import { useSidebarRuntime } from './useSidebarRuntime'

const selection: SidebarSelection = { kind: 'filter', filter: 'active' }

function makeTypeEntry(title: string): VaultEntry {
  return {
    path: `/vault/type/${title.toLowerCase()}.md`,
    filename: `${title.toLowerCase()}.md`,
    title,
    isA: 'Type',
    aliases: [],
    belongsTo: [],
    relatedTo: [],
    status: null,
    owner: null,
    cadence: null,
    archived: false,
    modifiedAt: 1700000000,
    createdAt: null,
    fileSize: 200,
    snippet: '',
    wordCount: 0,
    relationships: {},
    icon: null,
    color: null,
    order: null,
    sidebarLabel: null,
    outgoingLinks: [],
    properties: {},
  }
}

function renderRuntime(entries: VaultEntry[]) {
  const onSelectNote = vi.fn()
  const { result } = renderHook(() => useSidebarRuntime({ entries, selection, onSelect: vi.fn(), onSelectNote }))
  return { onSelectNote, runtime: () => result.current }
}

describe('useSidebarRuntime', () => {
  it('opens the type note for a section, falling back to the lowercase key', () => {
    const projectType = makeTypeEntry('Project')
    const { onSelectNote, runtime } = renderRuntime([projectType])

    act(() => runtime().sectionProps.onSelectTypeNote?.('Project'))

    expect(onSelectNote).toHaveBeenCalledWith(projectType)
  })

  it('ignores inherited object keys when resolving a type note', () => {
    const { onSelectNote, runtime } = renderRuntime([makeTypeEntry('Project')])

    act(() => runtime().sectionProps.onSelectTypeNote?.('constructor'))
    act(() => runtime().sectionProps.onSelectTypeNote?.('toString'))

    expect(onSelectNote).not.toHaveBeenCalled()
  })
})
