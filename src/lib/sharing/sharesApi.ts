import { shownName } from '../account/accountNames'
import type { NamedPerson } from '../account/accountTypes'
import { isIncomingShare, isInvitee, isOutgoingShare, isSharedRole, isVaultId } from './shareListGuards'
import { isNotePath, seatSummaryOf, type SeatSummary, type ShareLink, shareLinkOf } from './shareRecords'
import type { SharedRole } from './vaultAccess'

/**
 * The hosted service's share records (TOL-237 on the API of TOL-18): `/api/shares` on the page's
 * own origin, with the session cookie. A self-hosted server has no such API; the shell then
 * offers no sharing (`unavailable`).
 */

const SHARES = '/api/shares'
const INCOMING = '/api/shares/incoming'
const LINKS = '/api/links'

/** `*` for the whole vault, or the path of one note. */
export type ShareScope = string

export type SharePerson = NamedPerson

/** A share of the user's own vault. */
export interface OutgoingShare {
  id: string
  scope: ShareScope
  role: SharedRole
  grantee: SharePerson
}

/** Something another user shared with this one ("Shared with me"). */
export interface IncomingShare {
  id: string
  vaultId: string
  scope: ShareScope
  role: SharedRole
  owner: SharePerson | null
  /** What the note was called when it was shared; the front end may not know. */
  title?: string | null
  vault?: { name: string } | null
}

export interface OutgoingShares {
  /** The user's own vault; null when they have none to share. */
  vaultId: string | null
  shares: OutgoingShare[]
  /** The owner's paid seats and guest count (TOL-431); null when the front end does not say. */
  seats: SeatSummary | null
  /** The anyone-with-the-link permissions of the vault's notes (TOL-431). */
  links: ShareLink[]
}

/** Why a share request failed, for a message the user can act on. */
export type ShareErrorCode =
  | 'user_not_found'
  | 'invalid_request'
  | 'share_limit'
  | 'rate_limited'
  | 'seat_required'
  | 'guest_limit'
  | 'unavailable'
  | 'failed'

export class ShareApiError extends Error {
  readonly code: ShareErrorCode

  constructor(code: ShareErrorCode) {
    super(`The share request failed: ${code}`)
    this.name = 'ShareApiError'
    this.code = code
  }
}

/** Who to invite: an email address or a GitHub login; a user id names someone already shared with. */
export type Invitee = { email: string } | { github: string } | { userId: string }

const EMAIL = /^[^\s@]+@[^\s@]+$/u
const GITHUB_LOGIN = /^@?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))$/u

/** The invitee the user typed, or null when it is neither an email address nor a GitHub login. */
export function parseInvitee(text: string): { email: string } | { github: string } | null {
  const value = text.trim()
  if (EMAIL.test(value)) return { email: value }
  const login = GITHUB_LOGIN.exec(value)?.[1]
  return login ? { github: login } : null
}

/** How a person is named in the sharing UI: their GitHub login, else their email. */
export function personLabel(person: SharePerson | null): string {
  return person ? shownName(person) : ''
}

const KNOWN_ERRORS = new Set<ShareErrorCode>([
  'user_not_found',
  'invalid_request',
  'share_limit',
  'rate_limited',
  'seat_required',
  'guest_limit',
])

/** Statuses that mean there is no share API for this page: not signed in, or no vault service. */
const UNAVAILABLE_STATUSES = new Set([401, 503])

async function errorCode(response: Response): Promise<string | undefined> {
  const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null
  return body?.error?.code
}

function isKnownError(code: string | undefined): code is ShareErrorCode {
  return KNOWN_ERRORS.has(code as ShareErrorCode)
}

async function errorOf(response: Response): Promise<ShareApiError> {
  if (UNAVAILABLE_STATUSES.has(response.status)) return new ShareApiError('unavailable')
  const code = await errorCode(response)
  if (isKnownError(code)) return new ShareApiError(code)
  // A 404 without a share error is a page with no share API behind it.
  return new ShareApiError(response.status === 404 ? 'unavailable' : 'failed')
}

/** The only routes this module calls: the share API of the page's own origin. */
const SHARE_ROUTES = new Set([SHARES, LINKS])

/** `/api/shares`, `/api/shares/incoming`, `/api/shares/<id>` and `/api/links/<id>` all belong to the share API. */
function routeOf(path: string): string {
  return path.split('/').slice(0, 3).join('/')
}

function send(path: string, init: RequestInit): Promise<Response> {
  if (SHARE_ROUTES.has(routeOf(path))) {
    return fetch(path, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json', ...init.headers },
    }).catch(() => Promise.reject(new ShareApiError('failed')))
  }
  return Promise.reject(new ShareApiError('failed'))
}

/** One request to the share API; its failures are `ShareApiError`s. */
export async function callShareApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await send(path, init)
  if (!response.ok) throw await errorOf(response)
  const body = (await response.json().catch(() => null)) as T | null
  if (body === null) throw new ShareApiError('unavailable')
  return body
}

function isShareList(body: unknown): body is { shares: unknown[] } {
  return typeof body === 'object' && body !== null && Array.isArray((body as { shares?: unknown }).shares)
}

interface OutgoingBody {
  vaultId?: unknown
  shares: unknown[]
  seats?: unknown
  links?: unknown
}

function linksOf(value: unknown): ShareLink[] {
  return Array.isArray(value) ? value.map(shareLinkOf).filter((link) => link !== null) : []
}

/** The shares of the user's own vault, with its seats and public links; malformed records are left out. */
export async function listOutgoingShares(): Promise<OutgoingShares> {
  const body = await callShareApi<OutgoingBody>(SHARES)
  if (!isShareList(body)) throw new ShareApiError('unavailable')
  return {
    vaultId: isVaultId(body.vaultId) ? body.vaultId : null,
    shares: body.shares.filter(isOutgoingShare),
    seats: seatSummaryOf(body.seats),
    links: linksOf(body.links),
  }
}

/** What other users shared with this one; malformed records are left out. */
export async function listIncomingShares(): Promise<IncomingShare[]> {
  const body = await callShareApi<unknown>(INCOMING)
  if (!isShareList(body)) throw new ShareApiError('unavailable')
  return body.shares.filter(isIncomingShare)
}

export interface ShareRequest {
  vaultId: string
  invitee: Invitee
  role: SharedRole
  /** The note to share; none shares the whole vault. */
  path: string | null
  /** The owner confirmed the paid seat full vault access takes (TOL-431); only sent for the vault. */
  addSeat?: boolean
}

function scopeFields(path: string | null, addSeat: boolean | undefined) {
  if (path) return { path }
  return addSeat ? { addSeat: true } : {}
}

/**
 * Shares the vault or a note; sharing the same scope with the same person again changes the role.
 * A new member without `addSeat` is refused with `seat_required`; a guest above the cap with `guest_limit`.
 */
function isShareRequest({ vaultId, invitee, role, path }: ShareRequest): boolean {
  const pathOk = path === null || isNotePath(path)
  return pathOk && isVaultId(vaultId) && isInvitee(invitee) && isSharedRole(role)
}

export async function createShare(request: ShareRequest): Promise<OutgoingShare> {
  if (!isShareRequest(request)) throw new ShareApiError('invalid_request')
  const { vaultId, invitee, role, path, addSeat } = request
  const body = { ...invitee, role, vaultId, ...scopeFields(path, addSeat) }
  const { share } = await callShareApi<{ share: OutgoingShare }>(SHARES, { method: 'POST', body: JSON.stringify(body) })
  return share
}

/** Gives an existing share another role: the same person and scope, shared again. */
export function changeShareRole(vaultId: string, share: OutgoingShare, role: SharedRole): Promise<OutgoingShare> {
  const path = share.scope === '*' ? null : share.scope
  return createShare({ vaultId, invitee: { userId: share.grantee.userId }, role, path })
}

/** Withdraws a share; the person's open notes close at once. */
export async function revokeShare(id: string): Promise<void> {
  await callShareApi<{ revoked: boolean }>(`${SHARES}/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
