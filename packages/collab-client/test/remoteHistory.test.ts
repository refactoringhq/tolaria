import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ChangeEmitter } from '../../../apps/server/src/changeEmitter.ts'
import { closeVaultServer, createVaultServer } from '../../../apps/server/src/server.ts'
import { LocalDiskStore } from '../../../apps/server/src/store.ts'
import type { Vault } from '../../../apps/server/src/vault.ts'
import { createFixture, type Fixture, SEED_NOTES } from '../../../apps/server/test/helpers.ts'
import { RemoteError } from '../src/remoteHttp.ts'
import { remoteHistory } from '../src/remoteHistory.ts'
import { createRemoteHistory, createRemoteVaultBackend } from '../src/remoteVaultBackend.ts'

// TOL-421: the web app lists a note's checkpoints, reads one and restores it.

const TOKEN = 'test-token-0123456789'
const NOTE = 'projects/alpha.md'
const EDIT = '# Alpha\n\nAn edit.\n'

let fixture: Fixture
let vault: Vault
let server: Server
let baseUrl: string

beforeEach(async () => {
  fixture = await createFixture()
  vault = await fixture.openVault()
  server = await createVaultServer({
    vault,
    store: new LocalDiskStore(join(fixture.root, 'server', 'state')),
    token: TOKEN,
    maxBodyBytes: 1024 * 1024,
    collab: false,
    changes: new ChangeEmitter(),
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  await closeVaultServer(server)
  await vault.idle()
  await fixture.cleanup()
})

async function edit(content: string): Promise<void> {
  const files = createRemoteVaultBackend({ baseUrl, token: TOKEN }).files
  const current = await files.read(NOTE)
  await files.write(NOTE, content, { baseRevision: current.revision })
}

describe('note history on the remote', () => {
  it('lists the checkpoints, reads an earlier one and restores it', async () => {
    const history = createRemoteHistory({ baseUrl, token: TOKEN })
    await edit(EDIT)

    const checkpoints = await history.list(NOTE)
    expect(checkpoints).toHaveLength(2)
    const seed = checkpoints[1]
    expect(await history.read(NOTE, seed.id)).toBe(SEED_NOTES[NOTE])

    expect(await history.restore(NOTE, seed.id)).toBe('restored')
    expect(await history.restore(NOTE, seed.id)).toBe('unchanged')
    const after = await history.list(NOTE)
    expect(after).toHaveLength(3)
    expect(await history.read(NOTE, after[1].id)).toBe(EDIT)
  })

  it('reports a refusal with the status the server answered', async () => {
    const history = createRemoteHistory({ baseUrl, token: TOKEN })

    await expect(history.read(NOTE, 'not-a-checkpoint')).rejects.toMatchObject({ status: 400 })
    await expect(history.list('../outside.md')).rejects.toBeInstanceOf(RemoteError)
  })
})

describe('the deleted notes on the remote', () => {
  const NOTHING = { notes: [], next: null }
  const files = () => createRemoteVaultBackend({ baseUrl, token: TOKEN }).files

  it('lists a deleted note, reads what it said and brings it back', async () => {
    const history = createRemoteHistory({ baseUrl, token: TOKEN })
    expect(await history.deleted({ since: null })).toEqual(NOTHING)
    await files().delete([NOTE])

    const { notes, next } = await history.deleted({ since: null })
    expect(next).toBeNull()
    expect(notes).toMatchObject([{ path: NOTE, title: 'Alpha' }])
    const [{ checkpoint }] = notes
    expect(await history.read(NOTE, checkpoint)).toBe(SEED_NOTES[NOTE])

    expect(await history.restore(NOTE, checkpoint, { ifAbsent: true })).toBe('restored')
    expect((await files().read(NOTE)).content).toBe(SEED_NOTES[NOTE])
    expect(await history.deleted({ since: null })).toEqual(NOTHING)
  })

  it('does not bring a deleted note back over a newer one in its place', async () => {
    const history = createRemoteHistory({ baseUrl, token: TOKEN })
    await files().delete([NOTE])
    const [{ checkpoint }] = (await history.deleted({ since: null })).notes
    await files().write(NOTE, EDIT, { baseRevision: null })

    await expect(history.restore(NOTE, checkpoint, { ifAbsent: true })).rejects.toMatchObject({ status: 409 })

    expect((await files().read(NOTE)).content).toBe(EDIT)
  })

  it('asks for the notes deleted since a time', async () => {
    const history = createRemoteHistory({ baseUrl, token: TOKEN })
    await files().delete([NOTE])

    expect((await history.deleted({ since: new Date('2020-01-01') })).notes).toHaveLength(1)
    expect(await history.deleted({ since: new Date(Date.now() + 86_400_000) })).toEqual(NOTHING)
  })

  it('goes on where the part before ended', async () => {
    const asked: string[] = []
    const history = remoteHistory(async (path) => {
      asked.push(path)
      return Response.json(NOTHING)
    })

    await history.deleted({ since: null, cursor: 'a&b' })
    await history.deleted({ since: new Date('2026-01-02T03:04:05Z'), cursor: 'abc.2' })

    expect(asked).toEqual(['/v1/deleted?cursor=a%26b', '/v1/deleted?since=2026-01-02T03%3A04%3A05.000Z&cursor=abc.2'])
  })
})

describe('malformed answers', () => {
  const answering = (body: unknown) => remoteHistory(async () => Response.json(body))

  it.each([
    ['no checkpoints', { path: NOTE }],
    ['a checkpoint without an id', { path: NOTE, checkpoints: [{ time: 't', author: 'a', message: 'm' }] }],
    ['a checkpoint that is not an object', { path: NOTE, checkpoints: ['x'] }],
  ])('refuses a history with %s', async (_name, body) => {
    await expect(answering(body).list(NOTE)).rejects.toMatchObject({ status: 502 })
  })

  it.each([
    ['no notes', { next: null }],
    ['a note without a checkpoint', { notes: [{ path: NOTE, title: 'Alpha', type: null, deletedAt: 't', deletedBy: 'Ana' }], next: null }],
    ['a note that is not an object', { notes: ['x'], next: null }],
    ['no word on what follows', { notes: [] }],
  ])('refuses a list of deleted notes with %s', async (_name, body) => {
    await expect(answering(body).deleted({ since: null })).rejects.toMatchObject({ status: 502 })
  })

  it('refuses a restore answer without an outcome', async () => {
    await expect(answering({ path: NOTE }).restore(NOTE, 'a'.repeat(40))).rejects.toMatchObject({ status: 502 })
  })
})
