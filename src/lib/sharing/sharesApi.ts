import { ACCESS_VAULT_SCOPE } from '../../../packages/protocol/src/index'
import { accountFetch } from '../account/accountFetch'
import { shownName } from '../account/accountNames'
import type { NamedPerson } from '../account/accountTypes'
import { isShareInvitation, type ShareInvitation } from './invitationRecords'
import { isIncomingShare, isOutgoingShare, isVaultId } from './shareListGuards'
import { seatSummaryOf, type SeatSummary, type ShareLink, shareLinkOf } from './shareRecords'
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

export function isWholeVault({ scope }: { scope: ShareScope }): boolean {
  return scope === ACCESS_VAULT_SCOPE
}

export type SharePerson = NamedPerson

/** A share of the user's own vault. */
export interface OutgoingShare {
  id: string
  scope: ShareScope
  /** What the note was called when it was shared; the front end may not know. */
  title?: string | null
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
  /** Who was invited and hasn't accepted yet (TOL-638). */
  invitations: ShareInvitation[]
  /** The owner's paid seats and guest count (TOL-431); null when the front end does not say. */
  seats: SeatSummary | null
  /** The anyone-with-the-link permissions of the vault's notes (TOL-431). */
  links: ShareLink[]
}

/** The refusals the share API names. */
const NAMED_REFUSALS = [
  'invalid_request',
  'own_account',
  'share_limit',
  'rate_limited',
  'guest_limit',
  'seat_required',
  'seat_confirmation_required',
  'subscription_ended',
  'billing_error',
  'billing_unavailable',
  'note_not_found',
  'vault_unreachable',
] as const

/** Why a share request failed, for a message the user can act on. */
export type ShareErrorCode = (typeof NAMED_REFUSALS)[number] | 'not_found' | 'unavailable' | 'failed'

export class ShareApiError extends Error {
  readonly code: ShareErrorCode
  /** The whole answer, when the share API says more than the code. */
  readonly answer: unknown

  constructor(code: ShareErrorCode, answer: unknown = null) {
    super(`The share request failed: ${code}`)
    this.name = 'ShareApiError'
    this.code = code
    this.answer = answer
  }
}

/** Who to invite: an email address or a GitHub login. */
export type Invitee = { email: string } | { github: string }

const EMAIL = /^[^\s@]+@[^\s@]+$/u
const GITHUB_LOGIN = /^@?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))$/u

/** The invitee the user typed, or null when it is neither an email address nor a GitHub login. */
export function parseInvitee(text: string): Invitee | null {
  const value = text.trim()
  if (EMAIL.test(value)) return { email: value }
  const login = GITHUB_LOGIN.exec(value)?.[1]
  return login ? { github: login } : null
}

/** How a person is named in the sharing UI: their GitHub login, else their email. */
export function personLabel(person: SharePerson | null): string {
  return person ? shownName(person) : ''
}

/** Statuses that mean there is no share API for this page: not signed in, no such route or no vault service. */
const UNAVAILABLE_STATUSES = new Set([401, 404, 503])

/** The addresses of whole lists. Any other names one record, which may be gone: accepted, cancelled or removed. */
const LISTS = new Set([SHARES, INCOMING, LINKS])

function codeOfStatus(status: number, path: string): ShareErrorCode {
  if (status === 404 && !LISTS.has(path)) return 'not_found'
  return UNAVAILABLE_STATUSES.has(status) ? 'unavailable' : 'failed'
}

interface ShareRequest extends RequestInit {
  path: string
}

async function errorOf(response: Response, { path }: ShareRequest): Promise<ShareApiError> {
  const answer = (await response.json().catch(() => null)) as { error?: { code?: string } } | null
  const named = NAMED_REFUSALS.find((code) => code === answer?.error?.code)
  return new ShareApiError(named ?? codeOfStatus(response.status, path), answer)
}

/** The only routes this module calls: the share API of the page's own origin. */
const SHARE_ROUTES = new Set([SHARES, LINKS])

/** `/api/shares`, `/api/shares/incoming`, `/api/shares/<id>` and `/api/links/<id>` all belong to the share API. */
function routeOf(path: string): string {
  return path.split('/').slice(0, 3).join('/')
}

function send({ path, ...init }: ShareRequest): Promise<Response> {
  if (SHARE_ROUTES.has(routeOf(path))) {
    return accountFetch(path, {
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
  const request = { ...init, path }
  const response = await send(request)
  if (!response.ok) throw await errorOf(response, request)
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
  invitations?: unknown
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
    invitations: Array.isArray(body.invitations) ? body.invitations.filter(isShareInvitation) : [],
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

/** Gives an existing share another role: the same person and scope, shared again. */
export async function changeShareRole(vaultId: string, share: OutgoingShare, role: SharedRole): Promise<OutgoingShare> {
  const scope = share.scope === '*' ? {} : { path: share.scope }
  const body = JSON.stringify({ userId: share.grantee.userId, role, vaultId, ...scope })
  const answer = await callShareApi<{ share?: unknown }>(SHARES, { method: 'POST', body })
  if (!isOutgoingShare(answer.share)) throw new ShareApiError('failed')
  return answer.share
}

/** Withdraws a share, for its owner or for the person it was given to; their open notes close at once. */
export async function revokeShare(id: string): Promise<void> {
  await callShareApi<{ revoked: boolean }>(`${SHARES}/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
