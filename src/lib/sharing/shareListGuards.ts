import type { IncomingShare, OutgoingShare, SharePerson } from './sharesApi'
import type { SharedRole } from './vaultAccess'
import { isNotePath, isRecord } from './shareRecords'

/** Runtime checks of the share API's lists: a record that is not well-formed is left out, never trusted. */

const SHARED_ROLES = new Set(['editor', 'viewer'])

/** `editor` or `viewer`: the roles a person can be given. */
export function isSharedRole(role: unknown): role is SharedRole {
  return SHARED_ROLES.has(role as string)
}
const VAULT_ID = /^[A-Za-z0-9_-]{1,64}$/u

/** Text, or null when the front end has none. */
export function isNullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isPerson(value: unknown): value is SharePerson {
  if (!isRecord(value) || typeof value.userId !== 'string' || value.userId === '') return false
  return [value.name ?? null, value.email, value.github].every(isNullableText)
}

/** What shares and invitations have in common: an id, what is shared and the role. */
export function isShareBase(value: Record<string, unknown>): boolean {
  const scopeOk = value.scope === '*' || isNotePath(value.scope)
  return typeof value.id === 'string' && value.id !== '' && scopeOk && isSharedRole(value.role)
}

/** A vault id the shell may put in a `/vaults/<id>/` path. */
export function isVaultId(value: unknown): value is string {
  return typeof value === 'string' && VAULT_ID.test(value)
}

export function isOutgoingShare(value: unknown): value is OutgoingShare {
  return isRecord(value) && isShareBase(value) && isPerson(value.grantee) && isNullableText(value.title ?? null)
}

/** The names an incoming share may come with: the note's title and what its vault is called. */
function hasReadableNames({ title = null, vault = null }: Record<string, unknown>): boolean {
  return isNullableText(title) && (vault === null || (isRecord(vault) && typeof vault.name === 'string'))
}

export function isIncomingShare(value: unknown): value is IncomingShare {
  if (!isRecord(value) || !isShareBase(value) || !isVaultId(value.vaultId)) return false
  return hasReadableNames(value) && (value.owner === null || isPerson(value.owner))
}

/** Exactly one of `email` or `github`, as non-empty text. */
export function isInvitee(value: unknown): boolean {
  if (!isRecord(value) || Object.keys(value).length !== 1) return false
  const text = value.email ?? value.github
  return typeof text === 'string' && text !== ''
}
