import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invitation } from './invitations.testUtils'
import type { OutgoingShare } from './sharesApi'
import {
  forgetInvitation,
  forgetOutgoingShare,
  forgetShareLink,
  getSharing,
  refreshSharing,
  rememberInvitation,
  rememberOutgoingShare,
  rememberShareLink,
  resetSharingForTests,
  scheduleSharingLoad,
  subscribeSharing,
} from './sharingStore'

type RemoteWindow = { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

const SHARE: OutgoingShare = { id: 's_1', scope: '*', role: 'viewer', grantee: { userId: 'u_2', email: null, github: 'bo' } }
const INCOMING = { id: 's_9', vaultId: 'v_9', scope: 'a.md', role: 'editor', owner: null }

function routes(outgoing: Response, incoming: Response) {
  return vi.fn(async (input: RequestInfo | URL) => (String(input).endsWith('/incoming') ? incoming : outgoing).clone())
}

beforeEach(() => {
  resetSharingForTests()
  Object.assign(window as RemoteWindow, { TOLARIA_REMOTE_URL: 'https://front.test', TOLARIA_REMOTE_TOKEN: 'via-front' })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (window as RemoteWindow).TOLARIA_REMOTE_URL
  delete (window as RemoteWindow).TOLARIA_REMOTE_TOKEN
  resetSharingForTests()
})

describe('the share records of the page', () => {
  it('knows the own vault, its shares, who is invited and what is shared with the user', async () => {
    const open = invitation()
    vi.stubGlobal('fetch', routes(Response.json({ vaultId: 'v_1', shares: [SHARE], invitations: [open] }), Response.json({ shares: [INCOMING] })))
    const changed = vi.fn()
    subscribeSharing(changed)

    await refreshSharing()

    expect(getSharing()).toEqual({ status: 'available', vaultId: 'v_1', outgoing: [SHARE], invitations: [open], incoming: [INCOMING], seats: null, links: [] })
    expect(changed).toHaveBeenCalled()
  })

  it('offers no sharing without the hosted API', async () => {
    vi.stubGlobal('fetch', routes(new Response('{}', { status: 401 }), new Response('{}', { status: 401 })))

    await refreshSharing()

    expect(getSharing().status).toBe('unavailable')
  })

  it('keeps what it knew when a read fails', async () => {
    vi.stubGlobal('fetch', routes(Response.json({ vaultId: 'v_1', shares: [SHARE] }), Response.json({ shares: [] })))
    await refreshSharing()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))

    await refreshSharing()

    expect(getSharing().outgoing).toEqual([SHARE])
  })

  it('does nothing without a remote vault', async () => {
    delete (window as RemoteWindow).TOLARIA_REMOTE_URL
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    scheduleSharingLoad()
    await refreshSharing()

    expect(fetch).not.toHaveBeenCalled()
    expect(getSharing().status).toBe('unknown')
  })

  it('reads once, a moment after startup', async () => {
    vi.useFakeTimers()
    const fetch = routes(Response.json({ vaultId: 'v_1', shares: [] }), Response.json({ shares: [] }))
    vi.stubGlobal('fetch', fetch)

    scheduleSharingLoad()
    scheduleSharingLoad()
    expect(fetch).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_500)

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(getSharing().status).toBe('available')
  })

  it('shows a share created, changed or revoked in this page at once', () => {
    rememberOutgoingShare(SHARE)
    rememberOutgoingShare({ ...SHARE, role: 'editor' })
    expect(getSharing().outgoing).toEqual([{ ...SHARE, role: 'editor' }])

    forgetOutgoingShare(SHARE.id)
    expect(getSharing().outgoing).toEqual([])
  })

  it('shows an invitation sent, changed or taken back in this page at once (TOL-638)', () => {
    const open = invitation()
    rememberInvitation(open)
    rememberInvitation({ ...open, role: 'viewer' })
    expect(getSharing().invitations).toEqual([{ ...open, role: 'viewer' }])

    forgetInvitation(open.id)
    expect(getSharing().invitations).toEqual([])
  })

  it('knows the seats and public links, and shows a link changed or revoked in this page at once (TOL-431)', async () => {
    const seats = { paidSeats: 1, guestsPerSeat: 5, guests: 2 }
    const link = { id: 'l_1', scope: 'a.md', role: 'viewer', url: 'https://front.test/s/x' } as const
    vi.stubGlobal('fetch', routes(Response.json({ vaultId: 'v_1', shares: [], seats, links: [link] }), Response.json({ shares: [] })))
    await refreshSharing()
    expect(getSharing()).toMatchObject({ seats, links: [link] })

    rememberShareLink({ ...link, role: 'editor' })
    expect(getSharing().links).toEqual([{ ...link, role: 'editor' }])

    forgetShareLink(link.id)
    expect(getSharing().links).toEqual([])
  })
})
