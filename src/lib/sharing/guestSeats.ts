import type { OutgoingShare } from './sharesApi'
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

/**
 * What the person the owner typed already has: the note at `path`, or the whole vault, which has
 * every note. Without a path only the whole vault counts. Inviting them again would change nothing.
 */
export function shareHeldBy(shares: readonly OutgoingShare[], invitee: string, path: string | null): OutgoingShare | null {
  const wanted = normalized(invitee)
  const isWanted = ({ grantee }: OutgoingShare) => [grantee.email, grantee.github].some((name) => name !== null && normalized(name) === wanted)
  return shares.find((share) => (share.scope === '*' || share.scope === path) && isWanted(share)) ?? null
}
