import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { afterEach, expect, it } from 'vitest'
import { cloneGitVault, syncGitVault } from './gitRemote'
import { createGitVault } from './gitVault'
import { gitTestEnvironment, startGitTestServer } from './gitTestServer'
import { fetchTrackedGitBranch } from './fetchTrackedGitBranch'
import { gitVaultHasPendingChanges } from './vaultPendingChanges'

const author = { name: 'Phone QA', email: 'qa@example.invalid' }
const cleanup: (() => Promise<void>)[] = []
const gitProcessOptions = { env: gitTestEnvironment(), stdio: 'pipe' as const }
afterEach(async () => { for (const action of cleanup.splice(0).reverse()) await action() })

async function clonedVault() {
  const root = await mkdtemp(join(tmpdir(), 'tolaria-pending-'))
  cleanup.push(() => rm(root, { recursive: true, force: true }))
  const remote = join(root, 'team', 'vault.git')
  await mkdir(remote, { recursive: true })
  execFileSync('git', ['init', '--bare', '--initial-branch=main', remote], gitProcessOptions)
  const seed = join(root, 'seed')
  await mkdir(seed)
  await git.init({ fs, dir: seed, defaultBranch: 'main' })
  await writeFile(join(seed, 'note.md'), '# Initial\n')
  await createGitVault({ fs, dir: seed }).checkpoint(author)
  execFileSync('git', ['-C', seed, 'push', remote, 'main'], gitProcessOptions)
  const server = await startGitTestServer(root)
  cleanup.push(server.close)
  const phone = { fs, http: server.http, dir: join(root, 'phone') }
  const other = { fs, http: server.http, dir: join(root, 'other') }
  await cloneGitVault(phone, 'https://github.com/team/vault')
  await cloneGitVault(other, 'https://github.com/team/vault')
  return { phone, other }
}

it('reports a freshly cloned vault as having nothing to lose', async () => {
  const { phone } = await clonedVault()
  expect(await gitVaultHasPendingChanges(phone)).toBe(false)
})

it('reports edits that are on disk but not committed, and new files', async () => {
  const { phone } = await clonedVault()
  await writeFile(join(phone.dir, 'note.md'), '# Edited on the phone\n')
  expect(await gitVaultHasPendingChanges(phone)).toBe(true)
  await writeFile(join(phone.dir, 'note.md'), '# Initial\n')
  expect(await gitVaultHasPendingChanges(phone)).toBe(false)
  await writeFile(join(phone.dir, 'new.md'), '# New\n')
  expect(await gitVaultHasPendingChanges(phone)).toBe(true)
})

it('reports committed work that was not pushed, and clears once a sync pushes it', async () => {
  const { phone } = await clonedVault()
  await writeFile(join(phone.dir, 'note.md'), '# Committed only\n')
  await createGitVault(phone).checkpoint(author)
  expect(await gitVaultHasPendingChanges(phone)).toBe(true)
  await syncGitVault(phone, author)
  expect(await gitVaultHasPendingChanges(phone)).toBe(false)
})

it('does not count commits the phone has not fetched yet as the phone\'s own work', async () => {
  const { phone, other } = await clonedVault()
  await writeFile(join(other.dir, 'note.md'), '# Edited elsewhere\n')
  await syncGitVault(other, author)
  await fetchTrackedGitBranch({ ...phone, url: 'https://github.com/team/vault.git', ref: 'main' })
  expect(await gitVaultHasPendingChanges(phone)).toBe(false)
})

it('treats a missing remote tip or an unreadable checkout as pending', async () => {
  const { phone } = await clonedVault()
  await git.deleteRef({ fs, dir: phone.dir, ref: 'refs/remotes/origin/main' })
  expect(await gitVaultHasPendingChanges(phone)).toBe(true)
  expect(await gitVaultHasPendingChanges({ fs, dir: join(phone.dir, 'missing') })).toBe(true)
})
