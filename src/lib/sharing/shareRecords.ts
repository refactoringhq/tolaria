/** Records of the share API that are not shares (TOL-431, ADR 0327): public links and seats. */

/**
 * An anyone-with-the-link permission on one note. Whoever opens `url` is a
 * link visitor: not an account, not a named guest, not a paid seat. The front end gives every
 * visitor of the link the access ticket subject `link:<id>` and one grant on `scope`.
 */

/** Weakest first. */
export const LINK_ROLES = ['viewer', 'editor'] as const
export type LinkRole = (typeof LINK_ROLES)[number]

export interface ShareLink {
  id: string
  /** The note the link opens; a link never covers the whole vault. */
  scope: string
  /** What the note was called when the link was made or changed; the front end may not know. */
  title?: string | null
  role: LinkRole
  /** What the owner copies and sends. */
  url: string
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const NOTE_FILE = /\.md$/iu

/** A vault-relative path of one `.md` note: no leading slash, no empty, `.` or `..` segment. */
export function isNotePath(path: unknown): path is string {
  if (typeof path !== 'string' || !NOTE_FILE.test(path) || path.includes('\\')) return false
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

export function isWebUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https?:\/\//iu.test(url)
}

/** The front end also knows `commenter`: until notes have comments, such a link only shows the note. */
function linkRoleOf(role: unknown): LinkRole | null {
  if (role === 'commenter') return 'viewer'
  return LINK_ROLES.find((known) => known === role) ?? null
}

/** A link as the share API reports it, or null for anything that is not a well-formed one. */
export function shareLinkOf(value: unknown): ShareLink | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null
  const { id, scope, url } = value
  const role = linkRoleOf(value.role)
  const title = typeof value.title === 'string' ? value.title : null
  return role && isNotePath(scope) && isWebUrl(url) ? { id, scope, title, role, url } : null
}

/** What the front end reports about the owner's plan. */
export interface SeatSummary {
  paidSeats: number
  guestsPerSeat: number
  /** Named guests counted against the cap. */
  guests: number
}

export function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

/** The seats of `GET /api/shares`, or null when absent or malformed. */
export function seatSummaryOf(value: unknown): SeatSummary | null {
  const seats = value as Partial<SeatSummary> | null | undefined
  const counts = [seats?.paidSeats, seats?.guestsPerSeat, seats?.guests]
  return counts.every(isCount) ? (seats as SeatSummary) : null
}
