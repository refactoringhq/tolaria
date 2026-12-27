import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OutgoingShare } from '../../lib/sharing/sharesApi'
import type { ShareLink } from '../../lib/sharing/shareLinksApi'
import { getSharing, resetSharingForTests, type SharingState } from '../../lib/sharing/sharingStore'
import { reportAccessDenied, resetVaultAccessForTests } from '../../lib/sharing/vaultAccess'
import { TooltipProvider } from '../ui/tooltip'
import { ShareNoteButton } from './ShareNoteButton'
import { VaultMenuHarness } from './vaultMenuHarness.testUtils'
import { isShareScopeChoice } from './useShareInvite'
import { isSharedRole } from '../../lib/sharing/shareListGuards'
import { isLinkChoice } from './useShareLink'

// TOL-431: members take a paid seat, named guests are free at five per seat, and anyone with a
// note's link can view or edit it as a link visitor until the owner turns it off.

type RemoteWindow = { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

const NOTE = 'notes/plan.md'
const TITLE = 'The plan'
const LINK: ShareLink = { id: 'l_1', scope: NOTE, role: 'editor', url: 'https://front.test/links/abc.def/?note=notes/plan.md' }

function guest(index: number): OutgoingShare {
  const id = `g${index}`
  return { id: `s_${id}`, scope: `${id}.md`, role: 'viewer', grantee: { userId: `u_${id}`, email: `${id}@example.com`, github: id } }
}

const MEMBER: OutgoingShare = { id: 's_m', scope: '*', role: 'editor', grantee: { userId: 'u_ana', email: 'ana@example.com', github: 'ana' } }
const FIVE_GUESTS = [0, 1, 2, 3, 4].map(guest)

function available(state: Partial<SharingState> = {}): SharingState {
  return { status: 'available', vaultId: 'v_1', outgoing: [], incoming: [], seats: null, links: [], ...state }
}

function shareApi(handlers: Partial<Record<string, (init: RequestInit) => Response>> = {}) {
  const routes = new Map(Object.entries(handlers))
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const handler = routes.get(`${init.method ?? 'GET'} ${String(input)}`)
    if (handler) return handler(init)
    if (String(input) === '/api/shares/incoming') return Response.json({ shares: [] })
    return Response.json({ vaultId: 'v_1', ...getSharing(), shares: getSharing().outgoing })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function sent(fetch: ReturnType<typeof shareApi>, method: string) {
  return fetch.mock.calls.filter(([, init]) => init?.method === method)
}

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.releasePointerCapture ??= () => {}
})

beforeEach(() => {
  Object.assign(window as RemoteWindow, { TOLARIA_REMOTE_URL: 'https://front.test', TOLARIA_REMOTE_TOKEN: 'via-front' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
  delete (window as RemoteWindow).TOLARIA_REMOTE_URL
  delete (window as RemoteWindow).TOLARIA_REMOTE_TOKEN
  resetSharingForTests()
  resetVaultAccessForTests()
})

async function openDialog(state: SharingState) {
  resetSharingForTests(state)
  render(<TooltipProvider><ShareNoteButton notePath={NOTE} noteTitle={TITLE} /></TooltipProvider>)
  fireEvent.click(screen.getByTestId('share-note-button'))
  await screen.findByTestId('share-dialog')
}

function chooseOption(trigger: HTMLElement, name: string) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
  fireEvent.click(screen.getByRole('option', { name }))
}

function invite(who: string) {
  fireEvent.change(screen.getByTestId('share-invitee'), { target: { value: who } })
  fireEvent.click(screen.getByTestId('share-invite'))
}

describe('the entire vault takes a paid seat', () => {
  it('shows the seat that will be added, and Cancel adds nothing', async () => {
    const fetch = shareApi()
    await openDialog(available({ seats: { paidSeats: 1, guestsPerSeat: 5, guests: 0 } }))

    chooseOption(screen.getByTestId('share-scope'), 'Entire vault')
    expect(screen.getByTestId('share-access-note')).toHaveTextContent('Member · full vault access always takes a paid seat.')
    invite('@bo')

    expect(await screen.findByTestId('share-seat-confirmation')).toHaveTextContent('@bo gets the entire vault as a member. That adds 1 paid seat: 1 → 2 seats.')
    fireEvent.click(screen.getByTestId('share-seat-cancel'))

    expect(screen.queryByTestId('share-seat-confirmation')).toBeNull()
    expect(screen.getByTestId('share-success')).toHaveTextContent('Nothing changed: no seat was added.')
    expect(sent(fetch, 'POST')).toHaveLength(0)
  })

  it('invites the member with the seat once confirmed', async () => {
    const fetch = shareApi({ 'POST /api/shares': () => Response.json({ share: MEMBER }, { status: 201 }) })
    await openDialog(available())

    chooseOption(screen.getByTestId('share-scope'), 'Entire vault')
    invite('ana@example.com')
    expect(screen.getByTestId('share-seat-confirmation')).toHaveTextContent('That adds 1 paid seat to your plan.')
    fireEvent.click(screen.getByTestId('share-seat-confirm'))

    await screen.findByTestId('share-success')
    expect(JSON.parse(String(sent(fetch, 'POST')[0]?.[1]?.body))).toMatchObject({ email: 'ana@example.com', addSeat: true })
  })

  it('says when the front end still asks for a seat', async () => {
    shareApi({ 'POST /api/shares': () => Response.json({ error: { code: 'seat_required' } }, { status: 402 }) })
    await openDialog(available())

    chooseOption(screen.getByTestId('share-scope'), 'Entire vault')
    invite('@bo')
    fireEvent.click(screen.getByTestId('share-seat-confirm'))

    expect(await screen.findByTestId('share-error')).toHaveTextContent('Full vault access needs a paid seat.')
  })
})

describe('named guests are free, five per paid seat', () => {
  it('counts the guest places and labels members and guests', async () => {
    shareApi()
    await openDialog(available({ outgoing: [MEMBER, guest(0)], seats: { paidSeats: 2, guestsPerSeat: 5, guests: 1 } }))

    expect(screen.getByTestId('share-access-note')).toHaveTextContent('Guest · free. 1 of 10 guest places used.')
    chooseOption(screen.getByTestId('share-scope'), 'Entire vault')
    const kinds = screen.getAllByTestId('share-person-kind').map((label) => label.textContent)
    expect(kinds).toEqual(['Member', 'Guest'])
  })

  it('blocks a sixth guest without asking the front end', async () => {
    const fetch = shareApi()
    await openDialog(available({ outgoing: FIVE_GUESTS, seats: { paidSeats: 1, guestsPerSeat: 5, guests: 5 } }))

    expect(screen.getByTestId('share-access-note')).toHaveTextContent('All 5 guest places are used.')
    invite('@newcomer')

    expect(await screen.findByTestId('share-error')).toHaveTextContent('All guest places are used. Add a paid seat or remove a guest first.')
    expect(sent(fetch, 'POST')).toHaveLength(0)
  })

  it('still shares this note with someone who is already a guest', async () => {
    const fetch = shareApi({ 'POST /api/shares': () => Response.json({ share: { ...guest(0), scope: NOTE } }, { status: 201 }) })
    await openDialog(available({ outgoing: FIVE_GUESTS, seats: { paidSeats: 1, guestsPerSeat: 5, guests: 5 } }))

    invite('g0@example.com')

    await screen.findByTestId('share-success')
    expect(sent(fetch, 'POST')).toHaveLength(1)
  })

  it('says when the front end refuses a guest above the cap', async () => {
    shareApi({ 'POST /api/shares': () => Response.json({ error: { code: 'guest_limit' } }, { status: 409 }) })
    await openDialog(available())

    invite('@bo')

    expect(await screen.findByTestId('share-error')).toHaveTextContent('All guest places are used.')
  })
})

describe('anyone with the link', () => {
  it('is off until the owner picks what the link allows, then shows the link', async () => {
    const fetch = shareApi({ 'POST /api/links': () => Response.json({ link: LINK }, { status: 201 }) })
    await openDialog(available())

    expect(screen.getByTestId('share-link-role')).toHaveTextContent('No access')
    expect(screen.queryByTestId('share-link-url')).toBeNull()
    chooseOption(screen.getByTestId('share-link-role'), 'Can edit')

    expect(await screen.findByTestId('share-link-url')).toHaveValue(LINK.url)
    expect(JSON.parse(String(sent(fetch, 'POST')[0]?.[1]?.body))).toEqual({ path: NOTE, title: TITLE, role: 'editor' })
    expect(screen.getByTestId('share-link-section')).toHaveTextContent('appear as “Link visitor”')
  })

  it('changes what the link allows, and turns it off at once', async () => {
    const fetch = shareApi({
      'POST /api/links': (init) => Response.json({ link: { ...LINK, role: JSON.parse(String(init.body)).role } }),
      'DELETE /api/links/l_1': () => Response.json({ revoked: true }),
    })
    await openDialog(available({ links: [LINK] }))

    chooseOption(screen.getByTestId('share-link-role'), 'Can view')
    await waitFor(() => expect(screen.getByTestId('share-link-role')).toHaveTextContent('Can view'))
    chooseOption(screen.getByTestId('share-link-role'), 'No access')

    expect(await screen.findByTestId('share-link-status')).toHaveTextContent('Link turned off. Anyone using it lost access.')
    expect(screen.queryByTestId('share-link-url')).toBeNull()
    expect(sent(fetch, 'DELETE')).toHaveLength(1)
  })

  it('copies the link', async () => {
    shareApi()
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await openDialog(available({ links: [LINK] }))

    fireEvent.click(screen.getByTestId('share-link-copy'))

    expect(await screen.findByTestId('share-link-status')).toHaveTextContent('Link copied.')
    expect(writeText).toHaveBeenCalledWith(LINK.url)
  })

  it('reports a link change that failed', async () => {
    shareApi({ 'POST /api/links': () => Response.json({ error: { code: 'internal' } }, { status: 500 }) })
    await openDialog(available())

    chooseOption(screen.getByTestId('share-link-role'), 'Can view')

    expect(await screen.findByTestId('share-link-status')).toHaveTextContent("That didn't work.")
  })
})

describe('a link visitor', () => {
  /** The note is open through its link, and then the owner turns that link off. */
  function turnLinkOff(reload: () => void) {
    shareApi()
    window.history.replaceState(null, '', '/links/abc.def/')
    vi.stubGlobal('location', { ...window.location, pathname: '/links/abc.def/', reload })
    act(() => resetVaultAccessForTests({ kind: 'shared', access: { subject: 'link:l_1', grants: [{ scope: NOTE, role: 'editor' }] } }))
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    const { unmount } = render(<TooltipProvider><VaultMenuHarness /></TooltipProvider>)
    act(() => reportAccessDenied())
    return unmount
  }

  afterEach(() => sessionStorage.clear())

  it('gets the page about links that do not work, once the link was turned off', async () => {
    const reload = vi.fn()
    turnLinkOff(reload)
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    expect(screen.queryByTestId('access-revoked-dialog')).toBeNull()
  })

  it('is told so in the app when that page does not come, with no way into an account they do not have', async () => {
    const reload = vi.fn()
    const unmount = turnLinkOff(reload)
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    unmount()
    turnLinkOff(reload)

    const dialog = await screen.findByTestId('access-revoked-dialog')
    expect(dialog).toHaveTextContent('The owner turned this link off.')
    expect(screen.queryByTestId('access-revoked-home')).toBeNull()
    expect(screen.queryByTestId('access-revoked-shared-with-me')).toBeNull()
    expect(reload).toHaveBeenCalledOnce()
  })

  it.each([
    ['editor', 'Link visitor · Can edit'],
    ['viewer', 'Link visitor · View only'],
  ] as const)('is told they are a link visitor who can %s', (role, label) => {
    shareApi()
    window.history.replaceState(null, '', '/links/abc.def/')
    act(() => resetVaultAccessForTests({ kind: 'shared', access: { subject: 'link:l_1', grants: [{ scope: NOTE, role }] } }))
    render(<TooltipProvider><VaultMenuHarness /></TooltipProvider>)

    expect(screen.getByTestId('status-shared-role')).toHaveTextContent(label)
  })
})

describe('the select values', () => {
  it('only takes the scopes and link permissions the dialog offers', () => {
    expect(['note', 'vault', '*', 'owner'].map(isShareScopeChoice)).toEqual([true, true, false, false])
    expect(['off', 'viewer', 'commenter', 'editor', 'owner', ''].map(isLinkChoice)).toEqual([true, true, false, true, false, false])
    expect(['editor', 'viewer', 'owner', 'commenter'].map(isSharedRole)).toEqual([true, true, false, false])
  })
})
