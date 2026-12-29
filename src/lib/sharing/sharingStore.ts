import { isTauri } from '../../mock-tauri'
import { remoteVaultConfig } from '../vaultBackend/remoteConfig'
import type { ShareInvitation } from './invitationRecords'
import { isPublicLinkPage } from './sharedVaultLocation'
import {
  type IncomingShare,
  listIncomingShares,
  listOutgoingShares,
  type OutgoingShare,
  ShareApiError,
} from './sharesApi'
import type { SeatSummary, ShareLink } from './shareRecords'

/**
 * The page's view of the share records (TOL-237): whether this deployment offers sharing,
 * the user's own vault and its shares, and what others shared with them. Read once after
 * startup and again when a sharing surface opens, so the dialogs open on what is known.
 */
export interface SharingState {
  /** `unknown` until the first answer; `unavailable` without the hosted share API. */
  status: 'unknown' | 'available' | 'unavailable'
  vaultId: string | null
  outgoing: OutgoingShare[]
  /** Who was invited to the own vault and hasn't accepted yet (TOL-638). */
  invitations: ShareInvitation[]
  incoming: IncomingShare[]
  /** The owner's paid seats and guests (TOL-431); null when the front end does not say. */
  seats: SeatSummary | null
  /** The public links of the own vault's notes (TOL-431). */
  links: ShareLink[]
}

const INITIAL: SharingState = { status: 'unknown', vaultId: null, outgoing: [], invitations: [], incoming: [], seats: null, links: [] }
const UNAVAILABLE: SharingState = { ...INITIAL, status: 'unavailable' }
/** After the first paint and the note list: sharing is never on the startup path. */
const STARTUP_DELAY_MS = 1_500

let state: SharingState = INITIAL
let loading: Promise<void> | null = null
let scheduled = false
const listeners = new Set<() => void>()

export function getSharing(): SharingState {
  return state
}

export function subscribeSharing(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function publish(next: SharingState): void {
  state = next
  for (const listener of listeners) listener()
}

/**
 * Only the web build talking to a server can have the hosted share API next to it. Whoever opened
 * a public link is nobody to that API, also when the browser has someone's session.
 */
function mayOfferSharing(): boolean {
  return !isTauri() && remoteVaultConfig() !== null && !isPublicLinkPage()
}

async function load(): Promise<void> {
  try {
    const [outgoing, incoming] = await Promise.all([listOutgoingShares(), listIncomingShares()])
    const { shares, ...vault } = outgoing
    publish({ status: 'available', ...vault, outgoing: shares, incoming })
  } catch (error) {
    if (error instanceof ShareApiError && error.code === 'unavailable') publish(UNAVAILABLE)
  }
}

/** Reads the share records again; one read at a time. A failed read keeps what was known. */
export function refreshSharing(): Promise<void> {
  if (!mayOfferSharing()) return Promise.resolve()
  loading ??= load().finally(() => {
    loading = null
  })
  return loading
}

/** The first read, once, a moment after startup. */
export function scheduleSharingLoad(): void {
  if (scheduled || !mayOfferSharing()) return
  scheduled = true
  setTimeout(() => void refreshSharing(), STARTUP_DELAY_MS)
}

/** A share was created or changed in this page: shown at once, before the next read. */
export function rememberOutgoingShare(share: OutgoingShare): void {
  const others = state.outgoing.filter((existing) => existing.id !== share.id)
  publish({ ...state, outgoing: [...others, share] })
}

/** A share was revoked in this page. */
export function forgetOutgoingShare(id: string): void {
  publish({ ...state, outgoing: state.outgoing.filter((share) => share.id !== id) })
}

/** Something others shared was given up in this page (TOL-675). */
export function forgetIncomingShare(id: string): void {
  publish({ ...state, incoming: state.incoming.filter((share) => share.id !== id) })
}

/** Someone was invited in this page, or their invitation changed. */
export function rememberInvitation(invitation: ShareInvitation): void {
  const others = state.invitations.filter((existing) => existing.id !== invitation.id)
  publish({ ...state, invitations: [...others, invitation] })
}

/** An invitation was taken back in this page. */
export function forgetInvitation(id: string): void {
  publish({ ...state, invitations: state.invitations.filter((invitation) => invitation.id !== id) })
}

/** A public link was turned on or changed in this page. */
export function rememberShareLink(link: ShareLink): void {
  const others = state.links.filter((existing) => existing.id !== link.id)
  publish({ ...state, links: [...others, link] })
}

/** A public link was turned off in this page. */
export function forgetShareLink(id: string): void {
  publish({ ...state, links: state.links.filter((link) => link.id !== id) })
}

/** Tests only. */
export function resetSharingForTests(next: SharingState = INITIAL): void {
  state = next
  loading = null
  scheduled = false
  listeners.clear()
}
