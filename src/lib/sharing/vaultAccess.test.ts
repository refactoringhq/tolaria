import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assertSharedVaultWritable,
  canChangeVault,
  canWritePath,
  checkVaultAccess,
  getVaultAccess,
  isLinkVisitor,
  isOwnVault,
  isTakenBack,
  isViewOnly,
  wasLinkVisitor,
  reportAccessDenied,
  resetVaultAccessForTests,
  roleOn,
  sharedRoleOf,
  subscribeVaultAccess,
  ViewOnlyAccessError,
  type VaultAccessState,
} from './vaultAccess'
import { ENDED, leaveHostedFront, NORA, openHostedFront, stubFront } from '../account/account.testUtils'
import { resetAccountForTests } from '../account/accountStore'
import { applySharedVaultBase, remoteVaultConfig } from '../vaultBackend/remoteConfig'
import type { VaultAccess } from '../../../packages/protocol/src/index'
import { subscribeSharedMoves } from './sharedMoves'

type RemoteWindow = { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

const NOTE = 'projects/alpha.md'
const viewerOfNote: VaultAccessState = { kind: 'shared', access: { subject: 'u_1', grants: [{ scope: NOTE, role: 'viewer' }] } }
const editorOfNote: VaultAccessState = { kind: 'shared', access: { subject: 'u_1', grants: [{ scope: NOTE, role: 'editor' }] } }
const vaultViewerNoteEditor: VaultAccessState = {
  kind: 'shared',
  access: { subject: 'u_1', grants: [{ scope: '*', role: 'viewer' }, { scope: NOTE, role: 'editor' }] },
}
const vaultEditor: VaultAccessState = { kind: 'shared', access: { subject: 'u_1', grants: [{ scope: '*', role: 'editor' }] } }

function openPage(path: string): void {
  window.history.replaceState(null, '', path)
  Object.assign(window as RemoteWindow, { TOLARIA_REMOTE_URL: 'https://front.test', TOLARIA_REMOTE_TOKEN: 'via-front' })
  applySharedVaultBase()
}

beforeEach(() => resetVaultAccessForTests())

afterEach(() => {
  vi.useRealTimers()
  leaveHostedFront()
  resetAccountForTests()
  resetVaultAccessForTests()
})

describe('what a share lets the user do', () => {
  it('takes the strongest role covering a path', () => {
    expect(roleOn(vaultViewerNoteEditor.kind === 'shared' ? vaultViewerNoteEditor.access.grants : [], NOTE)).toBe('editor')
    expect(roleOn([{ scope: NOTE, role: 'viewer' }], 'other.md')).toBeNull()
  })

  it('lets the owner do everything', () => {
    const owner: VaultAccessState = { kind: 'owner' }
    expect(canWritePath(owner, NOTE)).toBe(true)
    expect(canChangeVault(owner)).toBe(true)
    expect(isViewOnly(owner)).toBe(false)
    expect(sharedRoleOf(owner)).toBeNull()
  })

  it('lets a note editor change that note only, and not the vault', () => {
    expect(canWritePath(editorOfNote, NOTE)).toBe(true)
    expect(canWritePath(editorOfNote, 'other.md')).toBe(false)
    expect(canChangeVault(editorOfNote)).toBe(false)
    expect(sharedRoleOf(editorOfNote)).toBe('editor')
    expect(canWritePath(vaultViewerNoteEditor, NOTE)).toBe(true)
    expect(canChangeVault(vaultEditor)).toBe(true)
  })

  it('tells a note that was taken back from one that is still shared (TOL-637)', () => {
    expect(isTakenBack(viewerOfNote, 'other.md')).toBe(true)
    expect(isTakenBack(viewerOfNote, NOTE)).toBe(false)
    expect(isTakenBack(vaultEditor, 'other.md')).toBe(false)
  })

  it.each<VaultAccessState['kind']>(['owner', 'checking', 'revoked'])(
    'takes no single note for taken back while the access is %s',
    (kind) => {
      expect(isTakenBack({ kind } as VaultAccessState, NOTE)).toBe(false)
    },
  )

  it('makes a viewer, a share being checked and a revoked one read only', () => {
    expect(canWritePath(viewerOfNote, NOTE)).toBe(false)
    expect(isViewOnly(viewerOfNote)).toBe(true)
    expect(sharedRoleOf(viewerOfNote)).toBe('viewer')
    expect(isViewOnly({ kind: 'checking' })).toBe(true)
    expect(canWritePath({ kind: 'revoked' }, NOTE)).toBe(false)
  })
})

describe('the remote of a shared vault page', () => {
  it('is the same server under the vault prefix, applied once', () => {
    openPage('/vaults/v_1/')
    applySharedVaultBase()
    expect(remoteVaultConfig()).toEqual({ baseUrl: 'https://front.test/vaults/v_1', token: 'via-front', account: null })
  })

  it('stays the server itself on the own vault and without a remote', () => {
    window.history.replaceState(null, '', '/vaults/v_1/')
    applySharedVaultBase()
    expect(remoteVaultConfig()).toBeNull()
    openPage('/')
    expect(remoteVaultConfig()).toEqual({ baseUrl: 'https://front.test', token: 'via-front', account: null })
  })
})

describe("the page's access", () => {
  it('is the owner on the own vault, with no request', async () => {
    openPage('/')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    await checkVaultAccess()

    expect(getVaultAccess()).toEqual({ kind: 'owner' })
    expect(fetch).not.toHaveBeenCalled()
    expect(remoteVaultConfig()?.baseUrl).toBe('https://front.test')
  })

  it('is locked on the own vault while its subscription has ended (TOL-640)', async () => {
    openHostedFront()
    applySharedVaultBase()
    resetAccountForTests({ status: 'ready', account: ENDED })
    const fetch = stubFront({ '/api/account': () => Response.json(NORA) })
    const changed = vi.fn()
    const leave = subscribeVaultAccess(changed)

    const locked = getVaultAccess()
    expect(locked).toEqual({ kind: 'locked' })
    expect([canChangeVault(locked), canWritePath(locked, NOTE), isTakenBack(locked, NOTE)]).toEqual([false, false, false])
    expect([isViewOnly(locked), isOwnVault(locked)]).toEqual([true, true])
    expect(() => assertSharedVaultWritable('saving')).toThrow('The subscription of this vault has ended, so saving is not possible')

    reportAccessDenied()
    await vi.waitFor(() => expect(changed).toHaveBeenCalled())
    expect(getVaultAccess()).toEqual({ kind: 'owner' })
    expect(fetch.mock.calls.map(([address]) => address)).toEqual(['/api/account'])
    leave()
  })

  it("does not follow the user's own subscription on someone else's vault", () => {
    openHostedFront('/vaults/v_1/')
    applySharedVaultBase()
    resetAccountForTests({ status: 'ready', account: ENDED })
    resetVaultAccessForTests(vaultEditor)
    expect(getVaultAccess()).toEqual(vaultEditor)
  })

  it('is read only on a shared vault until the server says what is granted', async () => {
    openPage('/vaults/v_1/?note=projects%2Falpha.md')
    const access = { subject: 'u_1', grants: [{ scope: NOTE, role: 'editor' }] }
    const fetch = vi.fn(async () => Response.json({ protocolVersion: '1.10', access }))
    vi.stubGlobal('fetch', fetch)
    const changed = vi.fn()
    subscribeVaultAccess(changed)

    expect(getVaultAccess()).toEqual({ kind: 'checking' })
    expect(() => assertSharedVaultWritable('creating a note')).toThrow(ViewOnlyAccessError)
    await checkVaultAccess()

    expect(fetch).toHaveBeenCalledWith('https://front.test/vaults/v_1/v1/vault', expect.objectContaining({ headers: { authorization: 'Bearer via-front' } }))
    expect(getVaultAccess()).toEqual({ kind: 'shared', access })
    expect(changed).toHaveBeenCalled()
    expect(() => assertSharedVaultWritable('creating a note')).not.toThrow()
  })

  it('treats a token answer on a shared path as the owner', async () => {
    openPage('/vaults/v_1/')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access: { subject: null, grants: [{ scope: '*', role: 'owner' }] } })))

    await checkVaultAccess()

    expect(getVaultAccess()).toEqual({ kind: 'owner' })
  })

  it.each([
    ['no access field', { protocolVersion: '1.8' }],
    ['a body that is not JSON', 'not json'],
    ['grants that are not a list', { access: { subject: 'u_1', grants: 'all' } }],
    ['an unknown role', { access: { subject: 'u_1', grants: [{ scope: '*', role: 'admin' }] } }],
    ['a link visitor on the vault', { access: { subject: 'link:l_1', grants: [{ scope: '*', role: 'editor' }] } }],
    ['a link visitor on two notes', { access: { subject: 'link:l_1', grants: [{ scope: NOTE, role: 'editor' }, { scope: 'b.md', role: 'viewer' }] } }],
    ['a link visitor on a file that is not a note', { access: { subject: 'link:l_1', grants: [{ scope: '../x.md', role: 'viewer' }] } }],
    ['no subject without owner rights', { access: { subject: null, grants: [{ scope: '*', role: 'editor' }] } }],
  ])('stays read only when the answer has %s', async (_case, body) => {
    openPage('/vaults/v_1/')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body))))

    await checkVaultAccess()

    expect(getVaultAccess()).toEqual({ kind: 'checking' })
    expect(isViewOnly(getVaultAccess())).toBe(true)
  })

  it.each([401, 403, 404])('is revoked when the vault answers %i, and stops asking', async (status) => {
    openPage('/vaults/v_1/')
    const fetch = vi.fn(async () => new Response('{}', { status }))
    vi.stubGlobal('fetch', fetch)

    reportAccessDenied()
    await vi.waitFor(() => expect(getVaultAccess()).toEqual({ kind: 'revoked' }))
    await checkVaultAccess()

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each(['u_1', 'link:l_1'])('is revoked when every note %s was given is gone (TOL-658)', async (subject) => {
    openPage('/vaults/v_1/')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access: { subject, grants: [] } })))

    await checkVaultAccess()

    expect(getVaultAccess()).toEqual({ kind: 'revoked' })
  })

  it('says where the notes went before anyone hears of the new access (TOL-658)', async () => {
    openPage('/vaults/v_1/')
    const renamed: VaultAccess = { subject: 'u_1', grants: [{ scope: 'projects/beta.md', role: 'editor', id: 'a1' }] }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access: renamed })))
    resetVaultAccessForTests({ kind: 'shared', access: { subject: 'u_1', grants: [{ scope: NOTE, role: 'editor', id: 'a1' }] } })
    const heard: unknown[] = []
    subscribeVaultAccess(() => heard.push(getVaultAccess().kind))
    subscribeSharedMoves((moves) => heard.push([...moves], canWritePath(getVaultAccess(), 'projects/beta.md')))

    reportAccessDenied()
    await vi.waitFor(() => expect(heard).toHaveLength(4))

    expect(heard).toEqual(['checking', [[NOTE, 'projects/beta.md']], true, 'shared'])
  })

  it('tries again later while a failing server leaves the access unknown', async () => {
    vi.useFakeTimers()
    openPage('/vaults/v_1/')
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ access: { subject: 'u_1', grants: [{ scope: '*', role: 'viewer' }] } }))
    vi.stubGlobal('fetch', fetch)

    await checkVaultAccess()
    expect(getVaultAccess()).toEqual({ kind: 'checking' })
    await vi.advanceTimersByTimeAsync(5_000)
    await vi.advanceTimersByTimeAsync(5_000)

    expect(fetch).toHaveBeenCalledTimes(3)
    expect(sharedRoleOf(getVaultAccess())).toBe('viewer')
  })

  it('writes nothing on the old grants while a refused document is checked again (TOL-431)', async () => {
    openPage('/vaults/v_1/')
    let answer: (response: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answer = resolve })))
    resetVaultAccessForTests(editorOfNote)

    reportAccessDenied()

    expect(getVaultAccess()).toEqual({ kind: 'checking' })
    expect(canWritePath(getVaultAccess(), NOTE)).toBe(false)
    answer(Response.json({ access: { subject: 'u_1', grants: [{ scope: NOTE, role: 'viewer' }] } }))
    await vi.waitFor(() => expect(sharedRoleOf(getVaultAccess())).toBe('viewer'))
  })

  it('asks once while a check is running', async () => {
    openPage('/vaults/v_1/')
    const fetch = vi.fn(async () => Response.json({ access: { subject: 'u_1', grants: [{ scope: '*', role: 'viewer' }] } }))
    vi.stubGlobal('fetch', fetch)

    await Promise.all([checkVaultAccess(), checkVaultAccess()])

    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('a public-link visitor (TOL-431)', () => {
  it('is a shared access whose subject is a link', () => {
    const visitor: VaultAccessState = { kind: 'shared', access: { subject: 'link:l_1', grants: [{ scope: NOTE, role: 'editor' }] } }

    expect(isLinkVisitor(visitor)).toBe(true)
    expect(canWritePath(visitor, NOTE)).toBe(true)
    expect(canChangeVault(visitor)).toBe(false)
    expect(isLinkVisitor(editorOfNote)).toBe(false)
    expect(isLinkVisitor({ kind: 'owner' })).toBe(false)
    expect(isLinkVisitor({ kind: 'checking' })).toBe(false)
  })

  it('stays known as a link visitor once the link is revoked', async () => {
    openPage('/vaults/v_1/')
    resetVaultAccessForTests({ kind: 'shared', access: { subject: 'link:l_1', grants: [{ scope: NOTE, role: 'viewer' }] } })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))

    reportAccessDenied()

    await vi.waitFor(() => expect(getVaultAccess()).toEqual({ kind: 'revoked' }))
    expect(wasLinkVisitor()).toBe(true)
    resetVaultAccessForTests(editorOfNote)
    expect(wasLinkVisitor()).toBe(false)
  })
})
