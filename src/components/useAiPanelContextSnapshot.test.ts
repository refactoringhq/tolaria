import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { VaultEntry } from '../types'
import { scopeAiContextToVaults, useAiPanelContextSnapshot } from './useAiPanelContextSnapshot'

const makeEntry = (path: string, title: string): VaultEntry => ({
  path,
  filename: path.split('/').pop() ?? path,
  title,
  isA: 'Note',
  aliases: [],
  belongsTo: [],
  relatedTo: [],
  status: null,
  archived: false,
  modifiedAt: 1700000000,
  createdAt: 1700000000,
  fileSize: 100,
  snippet: '',
  wordCount: 0,
  relationships: {},
  icon: null,
  color: null,
  order: null,
  outgoingLinks: [],
})

const researchNote = makeEntry('/vaults/Research/findings.md', 'Research Findings')
const workNote = makeEntry('/vaults/Work/roadmap.md', 'Work Roadmap')

describe('scopeAiContextToVaults', () => {
  it('keeps only the items inside the given vaults', () => {
    expect(scopeAiContextToVaults([researchNote, workNote], ['/vaults/Research'])).toEqual([researchNote])
  })

  it('leaves items untouched when no vaults are given', () => {
    const items = [researchNote, workNote]

    expect(scopeAiContextToVaults(items, undefined)).toBe(items)
    expect(scopeAiContextToVaults(items, [])).toBe(items)
  })

  it('treats a blank vault path as the whole vault', () => {
    expect(scopeAiContextToVaults([researchNote, workNote], [''])).toEqual([researchNote, workNote])
  })
})

describe('useAiPanelContextSnapshot', () => {
  it('leaves notes from vaults outside the run out of the context prompt', () => {
    const { result } = renderHook(() => useAiPanelContextSnapshot({
      activeEntry: researchNote,
      entries: [researchNote, workNote],
      input: '',
      openTabs: [researchNote, workNote],
      noteList: [
        { path: researchNote.path, title: researchNote.title, type: 'Note' },
        { path: workNote.path, title: workNote.title, type: 'Note' },
      ],
      vaultPaths: ['/vaults/Research'],
    }))

    expect(result.current.contextPrompt).toContain('Research Findings')
    expect(result.current.contextPrompt).not.toContain('Work Roadmap')
    expect(result.current.contextPrompt).toContain('"totalNotes": 1')
  })
})
