import { createHmac, timingSafeEqual } from 'node:crypto'
import {
  ACCESS_LINK_SUBJECT_PREFIX,
  ACCESS_ROLES,
  ACCESS_TICKET_KEY_LABEL,
  ACCESS_TICKET_MAX_GRANTS,
  ACCESS_TICKET_MAX_LENGTH,
  ACCESS_TICKET_MAX_LIFETIME_MS,
  ACCESS_TICKET_PREFIX,
  ACCESS_TICKET_VERSION,
  ACCESS_VAULT_SCOPE,
  type AccessGrant,
  type AccessTicketPayload,
  type DatedGrant,
} from '../../../packages/protocol/src/index.ts'
import { Access } from './access.ts'
import { type CoAuthor, isCoAuthor } from './coAuthors.ts'
import { isCommitId } from './commitId.ts'
import { vaultPath } from './paths.ts'
import { isRecord } from './requestBody.ts'

/**
 * Access tickets (protocol 1.9): `ta1.<payload>.<signature>`, both base64url. The signature is
 * HMAC-SHA256 over `ta1.<payload>` with a key derived from the server token, so whoever holds
 * the token (the owner, or the front end acting for users) can mint them and nobody else can.
 */

/** A minting clock slightly ahead of the server's is tolerated by this much. */
const CLOCK_SKEW_MS = 60_000
const MAX_SUBJECT_LENGTH = 200

export function accessTicketKey(token: string): Buffer {
  return createHmac('sha256', token).update(ACCESS_TICKET_KEY_LABEL).digest()
}

function signature(key: Buffer, signed: string): Buffer {
  return createHmac('sha256', key).update(signed).digest()
}

/** Mints a ticket. The server only verifies them; tests and self-hosted front ends sign. */
export function signAccessTicket(payload: AccessTicketPayload, key: Buffer): string {
  const signed = `${ACCESS_TICKET_PREFIX}${Buffer.from(JSON.stringify(payload)).toString('base64url')}`
  return `${signed}.${signature(key, signed).toString('base64url')}`
}

export function isAccessTicket(credential: string): boolean {
  return credential.startsWith(ACCESS_TICKET_PREFIX)
}

function signedPart(ticket: string, key: Buffer): string | null {
  if (ticket.length > ACCESS_TICKET_MAX_LENGTH || !isAccessTicket(ticket)) return null
  const dot = ticket.lastIndexOf('.')
  const signed = ticket.slice(0, dot)
  const given = Buffer.from(ticket.slice(dot + 1), 'base64url')
  const expected = signature(key, signed)
  return given.length === expected.length && timingSafeEqual(given, expected) ? signed : null
}

function decoded(signed: string): unknown {
  try {
    return JSON.parse(Buffer.from(signed.slice(ACCESS_TICKET_PREFIX.length), 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

function isPathScope(scope: string): boolean {
  try {
    vaultPath(scope)
    return true
  } catch {
    return false
  }
}

/** What the minting front end calls a grant (since 1.14): it is only ever handed back. */
const GRANT_ID = /^[\w-]{1,64}$/u

function validId(id: unknown): boolean {
  return id === undefined || (typeof id === 'string' && GRANT_ID.test(id))
}

function validGrant(value: unknown): value is AccessGrant {
  if (!isRecord(value) || typeof value.scope !== 'string' || !validId(value.id)) return false
  if (value.scope === ACCESS_VAULT_SCOPE) return ACCESS_ROLES.includes(value.role as AccessGrant['role'])
  return (value.role === 'viewer' || value.role === 'editor') && isPathScope(value.scope)
}

function validGrants(value: unknown): value is AccessGrant[] {
  return Array.isArray(value) && value.length > 0 && value.length <= ACCESS_TICKET_MAX_GRANTS && value.every(validGrant)
}

function validSubject(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_SUBJECT_LENGTH
}

function validTimes({ iat, exp }: Record<string, unknown>, now: number): boolean {
  if (!Number.isSafeInteger(iat) || !Number.isSafeInteger(exp)) return false
  const [issued, expires] = [iat as number, exp as number]
  return issued <= now + CLOCK_SKEW_MS && expires > now && expires - issued <= ACCESS_TICKET_MAX_LIFETIME_MS
}

const NOTE_FILE = /\.md$/iu

const isOnNote = ({ scope }: AccessGrant): boolean => scope !== ACCESS_VAULT_SCOPE && NOTE_FILE.test(scope)

/** A public-link visitor holds exactly one note (since 1.12): never the vault scope or another file. */
function fitsSubject({ sub, grants }: Pick<AccessTicketPayload, 'sub' | 'grants'>): boolean {
  if (!sub.startsWith(ACCESS_LINK_SUBJECT_PREFIX)) return true
  return grants.length === 1 && grants.every(isOnNote)
}

/** The grant with its own commit, or the one given for all; null when that names something else than a note. */
function datedGrant({ at, ...grant }: DatedGrant, forAll: string | undefined): DatedGrant | null {
  const isNote = isOnNote(grant)
  if (at !== undefined) return isNote && isCommitId(at) ? { ...grant, at } : null
  if (forAll === undefined || grant.scope === ACCESS_VAULT_SCOPE) return grant
  return isNote ? { ...grant, at: forAll } : null
}

/**
 * The grants with the commit each note is named in (since 1.14). Null when one is malformed or
 * on something else than a note, which spoils the ticket: a grant must never cover more than
 * whoever minted it meant.
 */
function datedGrants(grants: readonly DatedGrant[], forAll: unknown): DatedGrant[] | null {
  if (forAll !== undefined && !isCommitId(forAll)) return null
  const dated = grants.map((grant) => datedGrant(grant, forAll))
  return dated.every((grant) => grant !== null) ? dated : null
}

/** The payload's grants are well-formed and fit its (already valid) subject. */
function validGrantsOf({ sub, grants }: Record<string, unknown>): boolean {
  return validGrants(grants) && fitsSubject({ sub: sub as string, grants })
}

/** The optional author (since 1.10): null when absent, undefined when malformed, which spoils the ticket. */
function authorOf(value: unknown): CoAuthor | null | undefined {
  if (value === undefined) return null
  return isCoAuthor(value) ? value : undefined
}

/** A payload of this version that is current and gives a subject what fits it. */
function isCurrent(payload: unknown, now: number): payload is Record<string, unknown> {
  if (!isRecord(payload) || payload.v !== ACCESS_TICKET_VERSION || !validSubject(payload.sub)) return false
  return validGrantsOf(payload) && validTimes(payload, now)
}

/** The access a ticket gives, or null when it is not authentic, not current or not well-formed. */
export function readAccessTicket(ticket: string, key: Buffer, now: number): Access | null {
  const signed = signedPart(ticket, key)
  const payload = signed === null ? null : decoded(signed)
  if (!isCurrent(payload, now)) return null
  const author = authorOf(payload.author)
  const grants = datedGrants(payload.grants as DatedGrant[], payload.at)
  if (author === undefined || !grants) return null
  return new Access(payload.sub as string, grants, payload.iat as number, author)
}

/** Grants from a request body, and the commit given for all of them, validated like a ticket's. */
export function grantsFrom(value: unknown, at: unknown): DatedGrant[] | null {
  if (value === undefined || (Array.isArray(value) && value.length === 0)) return []
  return validGrants(value) ? datedGrants(value, at) : null
}
