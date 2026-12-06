import type { IncomingShare, OutgoingShare, SharePerson } from './sharesApi'
import type { SharedRole } from './vaultAccess'
import { isNotePath } from './shareRecords'

/** Runtime checks of the share API's lists: a record that is not well-formed is left out, never trusted. */

const SHARED_ROLES = new Set(['editor', 'viewer'])

/** `editor` or `viewer`: the roles a person can be given. */
export function isSharedRole(role: unknown): role is SharedRole {
  return SHARED_ROLES.has(role as string)
}
const VAULT_ID = /^[A-Za-z0-9_-]{1,64}$/u

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isPerson(value: unknown): value is SharePerson {
  if (!isRecord(value) || typeof value.userId !== 'string' || value.userId === '') return false
  return isNullableText(value.email) && isNullableText(value.github)
}

function isShareBase(value: Record<string, unknown>): boolean {
  const scopeOk = value.scope === '*' || isNotePath(value.scope)
  return typeof value.id === 'string' && value.id !== '' && scopeOk && isSharedRole(value.role)
}

/** A vault id the shell may put in a `/vaults/<id>/` path. */
export function isVaultId(value: unknown): value is string {
  return typeof value === 'string' && VAULT_ID.test(value)
}

export function isOutgoingShare(value: unknown): value is OutgoingShare {
  return isRecord(value) && isShareBase(value) && isPerson(value.grantee)
}

export function isIncomingShare(value: unknown): value is IncomingShare {
  if (!isRecord(value) || !isShareBase(value) || !isVaultId(value.vaultId)) return false
  return value.owner === null || isPerson(value.owner)
}

const INVITEE_KEYS = ['email', 'github', 'userId'] as const

/** Exactly one of `email`, `github` or `userId`, as non-empty text. */
export function isInvitee(value: unknown): boolean {
  if (!isRecord(value)) return false
  const keys = Object.keys(value)
  const [key] = keys
  return keys.length === 1 && INVITEE_KEYS.includes(key as (typeof INVITEE_KEYS)[number]) && typeof value[key] === 'string' && value[key] !== ''
}
