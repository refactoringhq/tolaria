import type { TranslationKey } from '../../lib/i18n'
import type { ShareInvitation } from '../../lib/sharing/invitationRecords'
import { sharedVaultHref } from '../../lib/sharing/sharedVaultLocation'
import { type IncomingShare, type OutgoingShare, personLabel, ShareApiError, type ShareErrorCode } from '../../lib/sharing/sharesApi'
import { trackSharedWithMeOpened } from '../../lib/sharing/sharingAnalytics'
import { refreshSharing } from '../../lib/sharing/sharingStore'
import type { SharedRole } from '../../lib/sharing/vaultAccess'

/** What the sharing UI shows and does (TOL-237), apart from its components. */

const SHARE_ERROR_KEYS = new Map<ShareErrorCode, TranslationKey>([
  ['not_found', 'sharing.error.notFound'],
  ['own_account', 'sharing.error.ownAccount'],
  ['invalid_request', 'sharing.error.invalidRequest'],
  ['share_limit', 'sharing.error.shareLimit'],
  ['rate_limited', 'sharing.error.rateLimited'],
  ['seat_required', 'sharing.error.seatRequired'],
  ['guest_limit', 'sharing.error.guestLimit'],
  ['subscription_ended', 'sharing.error.subscriptionEnded'],
  ['billing_error', 'sharing.error.billingError'],
  ['billing_unavailable', 'sharing.error.billingUnavailable'],
  ['note_not_found', 'sharing.error.noteNotFound'],
  ['vault_unreachable', 'sharing.error.vaultUnreachable'],
  ['unavailable', 'sharing.error.unavailable'],
])

/** What the user reads when a share request fails. */
export function shareErrorKey(code: ShareErrorCode): TranslationKey {
  return SHARE_ERROR_KEYS.get(code) ?? 'sharing.error.failed'
}

export function shareFailureCode(error: unknown): ShareErrorCode {
  return error instanceof ShareApiError ? error.code : 'failed'
}

/** What the user reads after a failed change; one that came too late first brings the lists up to date. */
export function afterFailure(error: unknown): Promise<TranslationKey> {
  const code = shareFailureCode(error)
  const key = shareErrorKey(code)
  return code === 'not_found' ? refreshSharing().then(() => key) : Promise.resolve(key)
}

/** A role as the sharing UI names it. */
export function roleKey(role: SharedRole): TranslationKey {
  return role === 'editor' ? 'sharing.role.editor' : 'sharing.role.viewer'
}

export const SHARED_ROLES: readonly SharedRole[] = ['editor', 'viewer']

/** A share's scope for the sharing analytics. */
export function scopeKind(scope: string | null): 'note' | 'vault' {
  return scope && scope !== '*' ? 'note' : 'vault'
}

/** A note path as people read it: its file name without `.md`. */
export function noteName(path: string): string {
  const file = path.split('/').pop() ?? path
  return file.replace(/\.md$/iu, '')
}

/** What a dialog lists: for a note, what reaches it, its own and the whole vault's; for the vault, everything. */
function isListed({ scope }: { scope: string }, notePath: string | null): boolean {
  return notePath === null || scope === '*' || scope === notePath
}

/** The people with access a dialog shows, by name. */
export function sharesFor(shares: readonly OutgoingShare[], notePath: string | null): OutgoingShare[] {
  return shares.filter((share) => isListed(share, notePath)).sort((a, b) => personLabel(a.grantee).localeCompare(personLabel(b.grantee)))
}

/** The open invitations it shows above them, the newest first. */
export function invitationsFor(invitations: readonly ShareInvitation[], notePath: string | null): ShareInvitation[] {
  return invitations.filter((invitation) => isListed(invitation, notePath)).sort((a, b) => b.createdAt - a.createdAt)
}

/** A full navigation: the shell starts over on the shared vault, with its own backend and cache. */
export function openIncomingShare(share: IncomingShare): void {
  trackSharedWithMeOpened(scopeKind(share.scope), share.role)
  window.location.assign(sharedVaultHref(share.vaultId, share.scope === '*' ? null : share.scope))
}
