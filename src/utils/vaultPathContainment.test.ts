import { describe, expect, it } from 'vitest'
import {
  canWritePathToVault,
  isPathInsideVaultRoot,
  vaultPathComparisonKey,
  vaultRelativePathInsideRoot,
} from './vaultPathContainment'

describe('vault path containment', () => {
  it('matches expanded note paths against tilde vault roots', () => {
    expect(canWritePathToVault(
      '/Users/luca/Workspace/refactoring-vault/notes/example.md',
      '~/Workspace/refactoring-vault',
    )).toBe(true)
  })

  it('rejects expanded paths outside a tilde vault root', () => {
    expect(isPathInsideVaultRoot(
      '/Users/luca/Workspace/refactoring-vault-archive/notes/example.md',
      '~/Workspace/refactoring-vault',
    )).toBe(false)
  })

  it('returns the vault-relative path for paths inside the root', () => {
    expect(vaultRelativePathInsideRoot('/vault/work/note.md', '/vault/')).toBe('work/note.md')
    expect(vaultRelativePathInsideRoot('/private/tmp/vault/note.md', '/tmp/vault')).toBe('note.md')
    expect(vaultRelativePathInsideRoot('/vault', '/vault')).toBe('')
  })

  it('returns no relative path outside the root or without a root', () => {
    expect(vaultRelativePathInsideRoot('/vault-archive/note.md', '/vault')).toBeNull()
    expect(vaultRelativePathInsideRoot('/vault/note.md', '  ')).toBeNull()
  })

  it('keeps the note casing while matching Windows drive roots without case', () => {
    expect(vaultRelativePathInsideRoot('c:\\Vault\\Work\\Note.md', 'C:\\Vault')).toBe('Work/Note.md')
    expect(vaultRelativePathInsideRoot('\\\\?\\C:\\Vault\\note.md', 'c:/vault')).toBe('note.md')
  })

  it('builds comparison keys that ignore Windows case but keep POSIX case', () => {
    expect(vaultPathComparisonKey('C:\\Vault\\Note.md')).toBe(vaultPathComparisonKey('c:/vault/note.md'))
    expect(vaultPathComparisonKey('/Vault/Note.md')).not.toBe(vaultPathComparisonKey('/vault/note.md'))
  })

  it('treats a blank write scope as the whole remote vault', () => {
    expect(canWritePathToVault('work/note.md', '')).toBe(true)
    expect(canWritePathToVault('/elsewhere/note.md', ['/vault'])).toBe(false)
  })
})
