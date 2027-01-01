import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { createGitFetchClient, type GitFetch } from './gitFetchClient'
import { createGitFetchFixture } from './gitFetchTestFixture'
import { syncGitVault } from './gitRemote'
import { gitTestEnvironment, startGitTestServer } from './gitTestServer'

const author = { name: 'Test', email: 'qa@example.invalid' }
const note = 'note-0.md'
const change = '# Updated on Linux\n'

async function pushChange(seed: string, remote: string) {
  const run = (...args: string[]) =>
    execFileSync('git', ['-C', seed, ...args], { env: gitTestEnvironment(), stdio: 'pipe' })
  await writeFile(join(seed, note), change)
  run('-c', 'user.name=Test', '-c', 'user.email=qa@example.invalid', 'commit', '-m', 'Linux edit', '--', note)
  run('push', remote, 'main')
}

it.each(['/info/refs', '/git-upload-pack'])(
  'pulls the Linux edit in the same mobile session after a stale connection at %s',
  async (endpoint) => {
    const fixture = await createGitFetchFixture()
    try {
      const server = await startGitTestServer(join(fixture.remote, '../..'))
      try {
        let interrupt = false
        const http = createGitFetchClient(async (url, options) => {
          const { pathname } = new URL(url)
          if (interrupt && pathname.endsWith(endpoint)) {
            interrupt = false
            throw new Error('java.net.SocketException: Connection reset')
          }
          const route = pathname.endsWith('/info/refs')
            ? '/team/vault.git/info/refs?service=git-upload-pack'
            : '/team/vault.git/git-upload-pack'
          expect(url).toBe(`https://github.com${route}`)
          return fetch(new Request(new URL(route, server.url), options))
        })
        const context = { ...fixture.context, http }
        await syncGitVault(context, author)
        await pushChange(fixture.seed, fixture.remote)
        interrupt = true
        expect(await syncGitVault(context, author)).toMatchObject({ kind: 'synced', workspaceChanged: true })
        expect(interrupt).toBe(false)
        expect(await readFile(join(context.dir, note), 'utf8')).toBe(change)
      } finally {
        await server.close()
      }
    } finally {
      await fixture.close()
    }
  }
)

it.each([
  ['git-receive-pack', 1],
  ['git-upload-pack', 2]
] as const)('bounds attempts for %s on persistent failure', async (service, attempts) => {
  const request = vi.fn<GitFetch>().mockRejectedValue(new Error('Connection reset'))
  const url = `https://github.com/team/vault.git/${service}`
  await expect(createGitFetchClient(request).request({ url, method: 'POST' })).rejects.toThrow('Connection reset')
  expect(request).toHaveBeenCalledTimes(attempts)
})

it('honors cancellation even when the network reports a reset', async () => {
  const controller = new AbortController()
  const request = vi.fn<GitFetch>(async () => {
    controller.abort()
    throw new Error('Connection reset')
  })
  const url = 'https://github.com/team/vault.git/info/refs?service=git-upload-pack'
  await expect(createGitFetchClient(request).request({ url, signal: controller.signal })).rejects.toThrow(
    'Connection reset'
  )
  expect(request).toHaveBeenCalledOnce()
})

it('leaves authentication challenges to Git', async () => {
  const request = vi.fn<GitFetch>(async () => new Response(null, { status: 401 }))
  const url = 'https://github.com/team/vault.git/info/refs?service=git-upload-pack'
  expect(await createGitFetchClient(request).request({ url })).toMatchObject({ statusCode: 401 })
  expect(request).toHaveBeenCalledOnce()
})
