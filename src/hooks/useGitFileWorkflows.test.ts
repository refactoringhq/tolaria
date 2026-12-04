import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { VaultEntry } from '../types'
import { useGitFileWorkflows } from './useGitFileWorkflows'

const COMMIT_HASH = 'abc1234def5678'

function makeEntry(path: string): VaultEntry {
  const filename = path.split(/[\\/]/u).pop() ?? path
  return { path, filename, title: filename, isA: 'Note', outgoingLinks: [], snippet: '', wordCount: 0 } as unknown as VaultEntry
}

function renderWorkflows(historyRepositoryPath: string, entries: VaultEntry[]) {
  const onSelectNote = vi.fn()
  const onOpenTabWithContent = vi.fn()
  const { result } = renderHook(() =>
    useGitFileWorkflows({
      activeTabPath: null,
      allGitModifiedFiles: [],
      changesRepositoryPath: historyRepositoryPath,
      effectiveSelection: { kind: 'filter', filter: 'all' },
      entriesByPath: new Map(entries.map(entry => [entry.path, entry])),
      historyRepositoryPath,
      loadModifiedFilesForRepository: vi.fn(),
      onCloseAllTabs: vi.fn(),
      onOpenTabWithContent,
      onReplaceActiveTab: vi.fn(),
      onSelectNote,
      reloadVault: vi.fn(async () => entries),
      resolvedPath: historyRepositoryPath,
      selectedChangesModifiedFiles: [],
      setToastMessage: vi.fn(),
      tabs: [],
      vaultEntries: entries,
      visibleEntries: entries
    })
  )
  return { result, onSelectNote, onOpenTabWithContent }
}

function openFromHistory(historyRepositoryPath: string, entries: VaultEntry[], gitPath: string) {
  const rendered = renderWorkflows(historyRepositoryPath, entries)
  act(() => rendered.result.current.handlePulseOpenNote(gitPath, COMMIT_HASH))
  return rendered
}

describe('useGitFileWorkflows History view clicks (TOL-518)', () => {
  it.each([
    ['a vault-root note', 'C:\\Users\\ammon\\Vault', 'C:\\Users\\ammon\\Vault\\daily.md', 'daily.md'],
    ['a note in a subfolder', 'C:\\Users\\ammon\\Vault', 'C:\\Users\\ammon\\Vault\\projects\\plan.md', 'projects/plan.md'],
    ['a vault opened with an extended-length path', '\\\\?\\C:\\Users\\ammon\\Vault', '\\\\?\\C:\\Users\\ammon\\Vault\\projects\\plan.md', 'projects/plan.md'],
    ['a vault path with a trailing separator', 'C:\\Users\\ammon\\Vault\\', 'C:\\Users\\ammon\\Vault\\daily.md', 'daily.md'],
    ['a macOS or Linux note', '/Users/luca/Vault', '/Users/luca/Vault/projects/plan.md', 'projects/plan.md']
  ])('opens %s in commit diff mode', (_label, vaultPath, notePath, gitPath) => {
    const entry = makeEntry(notePath)
    const { result, onSelectNote, onOpenTabWithContent } = openFromHistory(vaultPath, [makeEntry(`${vaultPath}other.md`), entry], gitPath)

    expect(onSelectNote).toHaveBeenCalledWith(entry)
    expect(onOpenTabWithContent).not.toHaveBeenCalled()
    expect(result.current.pendingDiffRequest).toMatchObject({ path: notePath, commitHash: COMMIT_HASH })
  })

  it('keeps showing the deleted-note state for a file no longer in the vault', () => {
    const { result, onSelectNote, onOpenTabWithContent } = openFromHistory('C:\\Users\\ammon\\Vault', [makeEntry('C:\\Users\\ammon\\Vault\\daily.md')], 'archive/gone.md')

    expect(onSelectNote).not.toHaveBeenCalled()
    expect(onOpenTabWithContent).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Gone', __deletedNotePreview: true, __deletedRelativePath: 'archive/gone.md' }),
      'Content not available'
    )
    expect(result.current.pendingDiffRequest).toMatchObject({ commitHash: COMMIT_HASH })
  })
})
