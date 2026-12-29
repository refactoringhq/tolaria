import {
  ACCESS_LINK_SUBJECT_PREFIX,
  ACCESS_ROLES,
  ACCESS_VAULT_SCOPE,
  ROUTES,
  type AccessGrant,
  type AccessRole,
  type VaultAccess,
} from '../../../packages/protocol/src/index'
import { accountFetch } from '../account/accountFetch'
import { isOwnVaultReadOnly, refreshAccount, subscribeAccount } from '../account/accountStore'
import { askNothing } from '../account/freshness'
import { remoteVaultConfig } from '../vaultBackend/remoteConfig'
import { followGivenNotes, resetSharedMovesForTests } from './sharedMoves'
import { isPublicLinkPage, showsOthersVault } from './sharedVaultLocation'
import { isNotePath } from './shareRecords'

/**
 * What the user may do in the vault this page shows (TOL-237). The own vault is the owner's;
 * a vault shared with the user is read only until `GET /v1/vault` says what its `access`
 * grants, so nothing is written on a viewer's behalf meanwhile.
 *
 * - `owner`: everything (the own vault, the desktop app, demo data).
 * - `locked`: the own vault once its subscription has ended: it can be read, and nothing else (TOL-640).
 * - `checking`: a shared vault whose access is not known yet.
 * - `shared`: the grants the server reported.
 * - `revoked`: the share is gone, or every note of it; the server no longer shows this vault to the user.
 */
export type VaultAccessState =
  | { kind: 'owner' }
  | { kind: 'locked' }
  | { kind: 'checking' }
  | { kind: 'shared'; access: VaultAccess }
  | { kind: 'revoked' }

export type SharedRole = Exclude<AccessRole, 'owner'>

const OWNER: VaultAccessState = { kind: 'owner' }
const LOCKED: VaultAccessState = { kind: 'locked' }
const CHECKING: VaultAccessState = { kind: 'checking' }
const REVOKED: VaultAccessState = { kind: 'revoked' }
/** Answers that mean the vault is not (or no longer) shared with the user. */
const REFUSED_STATUSES = new Set([401, 403, 404])
const RETRY_MS = 5_000
const ROLE_RANK = new Map<AccessRole, number>([['viewer', 1], ['editor', 2], ['owner', 3]])

function rank(role: AccessRole): number {
  return ROLE_RANK.get(role) ?? 0
}

function grantCovers(grant: AccessGrant, path: string): boolean {
  return grant.scope === ACCESS_VAULT_SCOPE || grant.scope === path
}

/** The strongest role the grants give on `path`, or null when none covers it. */
export function roleOn(grants: readonly AccessGrant[], path: string): AccessRole | null {
  let best: AccessRole | null = null
  for (const grant of grants) {
    if (!grantCovers(grant, path)) continue
    if (!best || rank(grant.role) > rank(best)) best = grant.role
  }
  return best
}

function sharedGrants(state: VaultAccessState): readonly AccessGrant[] {
  return state.kind === 'shared' ? state.access.grants : []
}

function writesWith(role: AccessRole | null): boolean {
  return role === 'editor' || role === 'owner'
}

/** True for the user's own vault, whether or not it can be changed now. */
export function isOwnVault({ kind }: VaultAccessState): boolean {
  return kind === 'owner' || kind === 'locked'
}

/** True when the user may change the note at `path`. */
export function canWritePath(state: VaultAccessState, path: string): boolean {
  if (state.kind === 'owner') return true
  return writesWith(roleOn(sharedGrants(state), path))
}

/** True for a note that is no longer shared with the user, while others of the vault still are. */
export function isTakenBack(state: VaultAccessState, path: string): boolean {
  return state.kind === 'shared' && roleOn(state.access.grants, path) === null
}

/** True when the user may add, move or delete files: the owner, or an editor of the whole vault. */
export function canChangeVault(state: VaultAccessState): boolean {
  if (state.kind === 'owner') return true
  return writesWith(roleOn(sharedGrants(state), ACCESS_VAULT_SCOPE))
}

/** What the user may change now: files of the vault, and the note at the given path. */
export interface ChangeRights {
  vault: boolean
  note: boolean
}

export function changeRights(state: VaultAccessState, path: string | null): ChangeRights {
  return { vault: canChangeVault(state), note: canWritePath(state, path ?? '') }
}

/** The role to show for a shared vault: editor when any grant lets the user write. */
export function sharedRoleOf(state: VaultAccessState): SharedRole | null {
  if (state.kind !== 'shared') return null
  return state.access.grants.some((grant) => writesWith(grant.role)) ? 'editor' : 'viewer'
}

/** True for an anonymous visitor of a public link (TOL-431): neither a member nor a named guest. */
export function isLinkVisitor(state: VaultAccessState): boolean {
  return state.kind === 'shared' && (state.access.subject?.startsWith(ACCESS_LINK_SUBJECT_PREFIX) ?? false)
}

/** True when nothing in the vault may be changed: a viewer, an ended subscription, a share being checked, or a revoked one. */
export function isViewOnly(state: VaultAccessState): boolean {
  if (state.kind === 'owner') return false
  return sharedRoleOf(state) !== 'editor'
}

function isGrant(value: unknown): value is AccessGrant {
  const grant = value as Partial<AccessGrant> | null
  return typeof grant?.scope === 'string' && grant.scope !== '' && ACCESS_ROLES.includes(grant.role as AccessRole)
}

/** A link visitor holds one note (protocol 1.12), or none once it is gone, never the vault. */
function fitsLinkSubject({ subject, grants }: VaultAccess): boolean {
  if (!subject?.startsWith(ACCESS_LINK_SUBJECT_PREFIX)) return true
  return grants.length < 2 && grants.every((grant) => grant.role !== 'owner' && isNotePath(grant.scope))
}

/** A well-formed `access` of `GET /v1/vault`; anything else is not trusted with any role. */
function isSubject(subject: unknown): boolean {
  return subject === null || (typeof subject === 'string' && subject !== '')
}

function isGrantList(grants: unknown): grants is AccessGrant[] {
  return Array.isArray(grants) && grants.every(isGrant)
}

function isVaultAccess(value: unknown): value is VaultAccess {
  const access = value as Partial<VaultAccess> | null
  if (!isSubject(access?.subject) || !isGrantList(access?.grants)) return false
  return fitsLinkSubject(access as VaultAccess)
}

/** Owner only as the server reports the token: no subject and `owner` on the whole vault. */
function isOwnerAccess(access: VaultAccess): boolean {
  return access.subject === null && roleOn(access.grants, ACCESS_VAULT_SCOPE) === 'owner'
}

/** What the answer grants; null (still unknown, so read only) when it is malformed. */
function fromAccess(value: unknown): VaultAccessState | null {
  if (!isVaultAccess(value)) return null
  if (isOwnerAccess(value)) return OWNER
  if (value.subject === null) return null
  return value.grants.length === 0 ? REVOKED : { kind: 'shared', access: value }
}

// ── The page's state ────────────────────────────────────────────────────────

let state: VaultAccessState | null = null
/** This page was opened through a public link: it stays so after the link is revoked. */
let linkVisitorPage = false
let check: Promise<void> | null = null
let retry: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

function initialState(): VaultAccessState {
  return remoteVaultConfig() && showsOthersVault() ? CHECKING : OWNER
}

/** The own vault follows the user's own subscription; a shared one says in its grants what is left. */
export function getVaultAccess(): VaultAccessState {
  state ??= initialState()
  return state.kind === 'owner' && !showsOthersVault() && isOwnVaultReadOnly() ? LOCKED : state
}

export function subscribeVaultAccess(listener: () => void): () => void {
  listeners.add(listener)
  const leaveAccount = showsOthersVault() ? askNothing() : subscribeAccount(listener)
  return () => {
    listeners.delete(listener)
    leaveAccount()
  }
}

function publish(next: VaultAccessState): void {
  state = next
  linkVisitorPage ||= isLinkVisitor(next)
  if (next.kind === 'shared') followGivenNotes(next.access.grants)
  for (const listener of listeners) listener()
}

async function fetchAccess(): Promise<VaultAccessState | null> {
  const remote = remoteVaultConfig()
  if (!remote) return null
  const response = await accountFetch(`${remote.baseUrl}${ROUTES.vault}`, {
    headers: { authorization: `Bearer ${remote.token}` },
    cache: 'no-store',
  })
  if (REFUSED_STATUSES.has(response.status)) return REVOKED
  if (!response.ok) return null
  const body = (await response.json().catch(() => null)) as { access?: unknown } | null
  return fromAccess(body?.access)
}

function scheduleRetry(): void {
  if (retry || getVaultAccess().kind !== 'checking') return
  retry = setTimeout(() => {
    retry = null
    void checkVaultAccess()
  }, RETRY_MS)
}

/**
 * Asks the server what the user may do in this page's shared vault, once at a time. The own
 * vault needs no answer. A failure keeps what is known and tries again while still unknown.
 */
export function checkVaultAccess(): Promise<void> {
  if (!showsOthersVault() || getVaultAccess().kind === 'revoked') return Promise.resolve()
  check ??= fetchAccess()
    .then((next) => {
      if (next) publish(next)
      else scheduleRetry()
    }, scheduleRetry)
    .finally(() => {
      check = null
    })
  return check
}

/**
 * A live document was refused (a revoke or downgrade): nothing is written on the old grants
 * while the server is asked what is left, so a shared access falls back to `checking` first.
 * In the own vault only the subscription can have ended.
 */
export function reportAccessDenied(): void {
  if (!showsOthersVault()) {
    void refreshAccount()
    return
  }
  if (getVaultAccess().kind === 'shared') publish(CHECKING)
  void checkVaultAccess()
}

function whyViewOnly(): string {
  return getVaultAccess().kind === 'locked'
    ? 'The subscription of this vault has ended'
    : 'This vault was shared with you to view'
}

export class ViewOnlyAccessError extends Error {
  constructor(action: string) {
    super(`${whyViewOnly()}, so ${action} is not possible`)
    this.name = 'ViewOnlyAccessError'
  }
}

/** Refuses a change in a vault the user may only view, before anything is sent. */
export function assertSharedVaultWritable(action: string): void {
  if (isViewOnly(getVaultAccess())) throw new ViewOnlyAccessError(action)
}

/** True on a public link's page (TOL-431), whether or not the link still works: it has no account to go back to. */
export function wasLinkVisitor(): boolean {
  return linkVisitorPage || isPublicLinkPage()
}

/** Tests only: forget the page's state. */
export function resetVaultAccessForTests(next: VaultAccessState | null = null): void {
  if (retry) clearTimeout(retry)
  retry = null
  check = null
  state = next
  linkVisitorPage = next !== null && isLinkVisitor(next)
  listeners.clear()
  resetSharedMovesForTests(next ? sharedGrants(next) : [])
}
