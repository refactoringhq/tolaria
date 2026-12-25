import { describe, expect, it } from 'vitest'
import { noteFolderSegments } from './noteFolderPath'

describe('noteFolderSegments', () => {
  it('lists the folders from the vault root to the note', () => {
    expect(noteFolderSegments({ notePath: '/vault/Projects/2026/plan.md', vaultPath: '/vault' })).toEqual(['Projects', '2026'])
  })

  it('returns no folders for a note in the vault root', () => {
    expect(noteFolderSegments({ notePath: '/vault/plan.md', vaultPath: '/vault/' })).toEqual([])
  })

  it('reads Windows paths', () => {
    expect(noteFolderSegments({ notePath: 'C:\\Vault\\Notes\\todo.md', vaultPath: 'C:\\Vault' })).toEqual(['Notes'])
  })

  it.each([
    { notePath: '/elsewhere/plan.md', vaultPath: '/vault' },
    { notePath: '/vault/plan.md', vaultPath: '' },
    { notePath: '/vault/plan.md', vaultPath: undefined },
  ])('returns null when the note is not inside a known vault: %j', (input) => {
    expect(noteFolderSegments(input)).toBeNull()
  })
})
