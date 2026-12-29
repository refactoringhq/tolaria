import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OutgoingShare } from '../../lib/sharing/sharesApi'
import type { ShareLink } from '../../lib/sharing/shareLinksApi'
import { resetSharingForTests } from '../../lib/sharing/sharingStore'
import { reportAccessDenied, resetVaultAccessForTests } from '../../lib/sharing/vaultAccess'
import { TooltipProvider } from '../ui/tooltip'
import { available, bodiesSent, chooseOption, inviteFromDialog, NOTE, openShareDialog, shareApi, TITLE } from './shareDialog.testUtils'
import { VaultMenuHarness } from './vaultMenuHarness.testUtils'
import { isShareScopeChoice } from './useShareInvite'
import { isSharedRole } from '../../lib/sharing/shareListGuards'
import { isLinkChoice } from './useShareLink'

// TOL-431: members take a paid seat, named guests are free at five per seat, and anyone with a
// note's link can view or edit it as a link visitor until the owner turns it off.

type RemoteWindow = { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

const LINK: ShareLink = { id: 'l_1', scope: NOTE, role: 'editor', url: 'https://front.test/links/abc.def/?note=notes/plan.md' }

function guest(index: number): OutgoingShare {
  const id = `g${index}`
  return { id: `s_${id}`, scope: `${id}.md`, role: 'viewer', grantee: { userId: `u_${id}`, email: `${id}@example.com`, github: id } }
}

const MEMBER: OutgoingShare = { id: 's_m', scope: '*', role: 'editor', grantee: { userId: 'u_ana', email: 'ana@example.com', github: 'ana' } }
const FIVE_GUESTS = [0, 1, 2, 3, 4].map(guest)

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

describe('the entire vault takes a paid seat', () => {
  it('says so before anyone is invited', async () => {
    shareApi()
    await openShareDialog(available({ seats: { paidSeats: 1, guestsPerSeat: 5, guests: 0 } }))

    chooseOption(screen.getByTestId('share-scope'), 'Entire vault')

    expect(screen.getByTestId('share-access-note')).toHaveTextContent('Member · full vault access always takes a paid seat.')
  })

  it('says that a plan comes first when the owner has none', async () => {
    shareApi({ 'POST /api/shares': () => Response.json({ error: { code: 'seat_required' } }, { status: 402 }) })
    await openShareDialog(available())

    chooseOption(screen.getByTestId('share-scope'), 'Entire vault')
    inviteFromDialog('@bo')

    expect(await screen.findByTestId('share-error')).toHaveTextContent('Full vault access needs a paid plan. Choose one under Billing, then invite them.')
  })
})

describe('named guests are free, five per paid seat', () => {
  it('counts the guest places and labels members and guests', async () => {
    shareApi()
    await openShareDialog(available({ outgoing: [MEMBER, guest(0)], seats: { paidSeats: 2, guestsPerSeat: 5, guests: 1 } }))

    expect(screen.getByTestId('share-access-note')).toHaveTextContent('Guest · free. 1 of 10 guest places used.')
    chooseOption(screen.getByTestId('share-scope'), 'Entire vault')
    const kinds = screen.getAllByTestId('share-person-kind').map((label) => label.textContent)
    expect(kinds).toEqual(['Member', 'Guest on g0'])
  })

  it('still shares this note with someone who is already a guest', async () => {
    const fetch = shareApi({ 'POST /api/shares': () => Response.json({ share: { ...guest(0), scope: NOTE } }, { status: 201 }) })
    await openShareDialog(available({ outgoing: FIVE_GUESTS, seats: { paidSeats: 1, guestsPerSeat: 5, guests: 5 } }))

    inviteFromDialog('g0@example.com')

    await screen.findByTestId('share-success')
    expect(bodiesSent(fetch, 'POST')).toHaveLength(1)
  })

  it('says that every place is used, and that a sixth guest was refused', async () => {
    shareApi({ 'POST /api/shares': () => Response.json({ error: { code: 'guest_limit' } }, { status: 402 }) })
    await openShareDialog(available({ outgoing: FIVE_GUESTS, seats: { paidSeats: 1, guestsPerSeat: 5, guests: 5 } }))

    expect(screen.getByTestId('share-access-note')).toHaveTextContent('All 5 guest places are used.')
    inviteFromDialog('@newcomer')

    expect(await screen.findByTestId('share-error')).toHaveTextContent('There’s no free guest place. Add a paid seat or remove a guest first.')
  })

  it('says that guests need a plan where there is no place at all', async () => {
    shareApi()
    await openShareDialog(available({ seats: { paidSeats: 0, guestsPerSeat: 5, guests: 0 } }))

    expect(screen.getByTestId('share-access-note')).toHaveTextContent('Inviting guests needs a paid plan. You can choose one under Billing.')
  })
})

describe('anyone with the link', () => {
  it('is off until the owner picks what the link allows, then shows the link', async () => {
    const fetch = shareApi({ 'POST /api/links': () => Response.json({ link: LINK }, { status: 201 }) })
    await openShareDialog(available())

    expect(screen.getByTestId('share-link-role')).toHaveTextContent('No access')
    expect(screen.queryByTestId('share-link-url')).toBeNull()
    chooseOption(screen.getByTestId('share-link-role'), 'Can edit')

    expect(await screen.findByTestId('share-link-url')).toHaveValue(LINK.url)
    expect(bodiesSent(fetch, 'POST')[0]).toEqual({ path: NOTE, title: TITLE, role: 'editor' })
    expect(screen.getByTestId('share-link-section')).toHaveTextContent('appear as “Link visitor”')
  })

  it('changes what the link allows, and turns it off at once', async () => {
    const fetch = shareApi({
      'POST /api/links': (init) => Response.json({ link: { ...LINK, role: JSON.parse(String(init.body)).role } }),
      'DELETE /api/links/l_1': () => Response.json({ revoked: true }),
    })
    await openShareDialog(available({ links: [LINK] }))

    chooseOption(screen.getByTestId('share-link-role'), 'Can view')
    await waitFor(() => expect(screen.getByTestId('share-link-role')).toHaveTextContent('Can view'))
    chooseOption(screen.getByTestId('share-link-role'), 'No access')

    expect(await screen.findByTestId('share-link-status')).toHaveTextContent('Link turned off. Anyone using it lost access.')
    expect(screen.queryByTestId('share-link-url')).toBeNull()
    expect(bodiesSent(fetch, 'DELETE')).toHaveLength(1)
  })

  it('copies the link', async () => {
    shareApi()
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await openShareDialog(available({ links: [LINK] }))

    fireEvent.click(screen.getByTestId('share-link-copy'))

    expect(await screen.findByTestId('share-link-status')).toHaveTextContent('Link copied.')
    expect(writeText).toHaveBeenCalledWith(LINK.url)
  })

  it.each([
    [500, 'internal', "That didn't work."],
    [404, 'note_not_found', 'This note isn’t saved in your vault yet.'],
    [503, 'vault_unreachable', 'Your vault can’t be reached right now, so nothing was changed.'],
  ])('reports a link change that failed: %i %s', async (status, code, text) => {
    shareApi({ 'POST /api/links': () => Response.json({ error: { code } }, { status }) })
    await openShareDialog(available())

    chooseOption(screen.getByTestId('share-link-role'), 'Can view')

    expect(await screen.findByTestId('share-link-status')).toHaveTextContent(text)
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
