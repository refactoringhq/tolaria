/** Records of the share API that are not shares (TOL-431, ADR 0327): public links and seats. */

/**
 * An anyone-with-the-link permission on one note. Whoever opens `url` is a
 * link visitor: not an account, not a named guest, not a paid seat. The front end gives every
 * visitor of the link the access ticket subject `link:<id>` and one grant on `scope`.
 */

/** Weakest first. `commenter` reads like a viewer until comments ship; the front end grants it `viewer`. */
export const LINK_ROLES = ['viewer', 'commenter', 'editor'] as const
export type LinkRole = (typeof LINK_ROLES)[number]

export interface ShareLink {
  id: string
  /** The note the link opens; a link never covers the whole vault. */
  scope: string
  role: LinkRole
  /** What the owner copies and sends. */
  url: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const NOTE_FILE = /\.md$/iu

/** A vault-relative path of one `.md` note: no leading slash, no empty, `.` or `..` segment. */
export function isNotePath(path: unknown): path is string {
  if (typeof path !== 'string' || !NOTE_FILE.test(path) || path.includes('\\')) return false
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

function isWebUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https?:\/\//iu.test(url)
}

/** A well-formed link of the share API; anything else is left out of the dialog. */
export function isShareLink(value: unknown): value is ShareLink {
  if (!isRecord(value) || typeof value.id !== 'string') return false
  return isNotePath(value.scope) && LINK_ROLES.includes(value.role as LinkRole) && isWebUrl(value.url)
}

/** What the front end reports about the owner's plan. */
export interface SeatSummary {
  paidSeats: number
  guestsPerSeat: number
  /** Named guests counted against the cap. */
  guests: number
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

/** The seats of `GET /api/shares`, or null when absent or malformed. */
export function seatSummaryOf(value: unknown): SeatSummary | null {
  const seats = value as Partial<SeatSummary> | null | undefined
  const counts = [seats?.paidSeats, seats?.guestsPerSeat, seats?.guests]
  return counts.every(isCount) ? (seats as SeatSummary) : null
}
