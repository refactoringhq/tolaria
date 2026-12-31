import { trackEvent } from '../telemetry'
import type { ShareErrorCode } from './sharesApi'
import type { LinkRole } from './shareRecords'
import type { SharedRole } from './vaultAccess'

/** Product analytics of sharing (TOL-237, TOL-431). No addresses, logins, ids or note paths. */

export type ShareScopeKind = 'note' | 'vault'
export type InviteeKind = 'email' | 'github'

/** `shared`: they had an account and got it at once; `invited`: they have to accept first. */
export function trackShareInvited(scope: ShareScopeKind, role: SharedRole, invitee: InviteeKind, outcome: 'shared' | 'invited'): void {
  trackEvent('share_invite_sent', { scope, role, invitee, outcome })
}

/** What the owner did with an open invitation (TOL-638). */
export function trackInvitation(action: 'role_changed' | 'renewed' | 'link_copied' | 'cancelled'): void {
  trackEvent('share_invitation_changed', { action })
}

/** Someone arrived at what they were invited to, right after accepting. */
export function trackInvitationOpened(scope: ShareScopeKind): void {
  trackEvent('share_invitation_opened', { scope })
}

export function trackShareInviteFailed(scope: ShareScopeKind, reason: ShareErrorCode): void {
  trackEvent('share_invite_failed', { scope, reason })
}

export function trackShareRoleChanged(scope: ShareScopeKind, role: SharedRole): void {
  trackEvent('share_role_changed', { scope, role })
}

export function trackShareRevoked(scope: ShareScopeKind): void {
  trackEvent('share_revoked', { scope })
}

export function trackSharedWithMeOpened(scope: ShareScopeKind, role: SharedRole): void {
  trackEvent('shared_with_me_opened', { scope, role })
}

/** Someone gave up what was shared with them (TOL-675). */
export function trackShareLeft(scope: ShareScopeKind): void {
  trackEvent('share_left', { scope })
}

/** The owner was shown that full vault access adds a paid seat, and what they chose. */
export function trackShareSeat(choice: 'prompted' | 'confirmed' | 'cancelled'): void {
  trackEvent('share_seat_confirmation', { choice })
}

export function trackShareLinkSet(role: LinkRole): void {
  trackEvent('share_link_set', { role })
}

export function trackShareLinkRevoked(): void {
  trackEvent('share_link_revoked', {})
}

export function trackShareLinkCopied(role: LinkRole): void {
  trackEvent('share_link_copied', { role })
}

/** A visitor of a public link went on to an account of their own. */
export function trackVisitorLeft(choice: 'log_in' | 'try'): void {
  trackEvent('share_link_visitor_left', { choice })
}
