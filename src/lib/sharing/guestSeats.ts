import { type OutgoingShare, personLabel } from './sharesApi'
import type { SeatSummary } from './shareRecords'

export type { SeatSummary } from './shareRecords'

/**
 * Members and guests (TOL-431, ADR 0327). Full vault access always takes a paid seat: whoever
 * holds a `*` share is a member. Everyone else shared with is a named guest of the notes they
 * were invited to, free, at most `guestsPerSeat` per paid seat. Public-link visitors are neither.
 */

export const GUESTS_PER_SEAT = 5

export interface GuestPlaces {
  used: number
  cap: number
  full: boolean
}

export type AccessKind = 'member' | 'guest'

function memberIds(shares: readonly OutgoingShare[]): Set<string> {
  return new Set(shares.filter((share) => share.scope === '*').map((share) => share.grantee.userId))
}

/** A member holds the whole vault; anyone else is a guest of their notes. */
export function accessKindOf(shares: readonly OutgoingShare[], userId: string): AccessKind {
  return memberIds(shares).has(userId) ? 'member' : 'guest'
}

function guestCount(shares: readonly OutgoingShare[]): number {
  const members = memberIds(shares)
  return new Set(shares.map((share) => share.grantee.userId).filter((id) => !members.has(id))).size
}

/** How many guest places are used of the cap; without seats from the front end, one seat is assumed. */
export function guestPlaces(seats: SeatSummary | null, shares: readonly OutgoingShare[]): GuestPlaces {
  const used = seats ? seats.guests : guestCount(shares)
  const cap = seats ? seats.paidSeats * seats.guestsPerSeat : GUESTS_PER_SEAT
  return { used, cap, full: used >= cap }
}

function normalized(text: string): string {
  return text.trim().replace(/^@/u, '').toLowerCase()
}

/** True when the invitee typed is someone the vault is already shared with: no new guest place. */
export function isKnownPerson(shares: readonly OutgoingShare[], invitee: string): boolean {
  const wanted = normalized(invitee)
  return shares.some((share) => [personLabel(share.grantee), share.grantee.email ?? ''].some((name) => normalized(name) === wanted))
}

export type InviteStep = 'send' | 'confirm_seat' | 'guest_limit'

export interface InviteSituation {
  scope: 'note' | 'vault'
  /** What the owner typed. */
  invitee: string
  shares: readonly OutgoingShare[]
  seats: SeatSummary | null
}

/**
 * What Invite does: a new member first confirms the paid seat, a new guest above the cap is
 * blocked until a seat is added or a guest removed, and everything else is sent.
 */
export function inviteStep({ scope, invitee, shares, seats }: InviteSituation): InviteStep {
  if (scope === 'vault') {
    const members = shares.filter((share) => share.scope === '*')
    return isKnownPerson(members, invitee) ? 'send' : 'confirm_seat'
  }
  if (isKnownPerson(shares, invitee)) return 'send'
  return guestPlaces(seats, shares).full ? 'guest_limit' : 'send'
}
