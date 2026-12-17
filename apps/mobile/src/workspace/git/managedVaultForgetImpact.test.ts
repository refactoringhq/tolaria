import { beforeEach, expect, it, vi } from 'vitest'
import { forgetManagedVault, managedVaultForgetImpact } from './managedGitStorage.native'

const state = vi.hoisted(() => ({
  directories: new Set<string>(), pending: vi.fn(async () => false),
  catalog: { vaults: [], localVaults: [], activeId: null } as unknown,
}))
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }))
vi.mock('./expoGitFileSystem', () => ({ createExpoGitFileSystem: () => ({}) }))
vi.mock('./vaultPendingChanges', () => ({ gitVaultHasPendingChanges: state.pending }))
vi.mock('./managedCatalogFile.native', () => ({
  readManagedCatalogFile: async () => structuredClone(state.catalog), writeManagedCatalogFile: async (next: unknown) => { state.catalog = next },
}))
vi.mock('expo-file-system', () => ({
  Paths: { document: 'file:///app' },
  Directory: class {
    uri: string
    constructor(...parts: (string | { uri: string })[]) { this.uri = parts.map(part => typeof part === 'string' ? part : part.uri).join('/') }
    get exists() { return state.directories.has(this.uri) }
    delete() { state.directories.delete(this.uri) }
  },
}))
const git = { id: 'vault-one', label: 'Notes', repositoryUrl: 'https://github.com/team/notes.git' }
const copy = { id: 'local-1a2b', label: 'Imported', directory: 'Local Vaults/local-1a2b' }
const linked = { id: 'local-linked', label: 'Linked', directory: 'Tolaria Vault' }
beforeEach(() => {
  state.pending.mockReset(); state.pending.mockResolvedValue(false)
  state.directories = new Set(['file:///app/Git Vaults/vault-one', 'file:///app/Local Vaults/local-1a2b', 'file:///app/Tolaria Vault'])
  state.catalog = { vaults: [git], localVaults: [copy, linked], activeId: null }
})

it('says a clean Git clone is deleted with nothing to lose', async () => {
  expect(await managedVaultForgetImpact('vault-one')).toEqual({ kind: 'git', deletesCopy: true, pending: false })
})

it('flags a Git clone with uncommitted or unpushed work', async () => {
  state.pending.mockResolvedValue(true)
  expect(await managedVaultForgetImpact('vault-one')).toEqual({ kind: 'git', deletesCopy: true, pending: true })
  expect(state.pending).toHaveBeenCalledWith(expect.objectContaining({ dir: expect.any(String) }))
})

it('treats an imported copy as holding work that exists only on the phone', async () => {
  expect(await managedVaultForgetImpact('local-1a2b')).toEqual({ kind: 'local', deletesCopy: true, pending: true })
  expect(state.pending).not.toHaveBeenCalled()
})

it('reports no deletion for a linked folder or a copy already gone from disk', async () => {
  expect(await managedVaultForgetImpact('local-linked')).toEqual({ kind: 'local', deletesCopy: false, pending: false })
  state.directories.delete('file:///app/Git Vaults/vault-one')
  expect(await managedVaultForgetImpact('vault-one')).toEqual({ kind: 'git', deletesCopy: false, pending: false })
  expect(state.pending).not.toHaveBeenCalled()
})

it('reading the impact never deletes anything', async () => {
  const before = [...state.directories]
  await managedVaultForgetImpact('vault-one'); await managedVaultForgetImpact('local-1a2b')
  expect([...state.directories]).toEqual(before)
  await forgetManagedVault('vault-one')
  expect(state.directories.has('file:///app/Git Vaults/vault-one')).toBe(false)
  expect(state.directories.has('file:///app/Tolaria Vault')).toBe(true)
})
