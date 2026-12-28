import { callShareApi, ShareApiError } from './sharesApi'
import { isNotePath, LINK_ROLES, type LinkRole, type ShareLink, shareLinkOf } from './shareRecords'

export { LINK_ROLES, type LinkRole, type ShareLink } from './shareRecords'

/** The public links of the own vault's notes (TOL-431, TOL-637), on the page's own origin. */
const LINKS = '/api/links'

export interface ShareLinkRequest {
  /** The note the link opens. */
  path: string
  /** What the note is called now: visitors read it before the note has loaded. */
  title: string
  role: LinkRole
}

function isShareLinkRequest({ path, role }: ShareLinkRequest): boolean {
  return isNotePath(path) && LINK_ROLES.includes(role)
}

/** Turns the note's link on, or changes what it allows; visitors with it open get the new role at once. */
export async function setShareLink(request: ShareLinkRequest): Promise<ShareLink> {
  if (!isShareLinkRequest(request)) throw new ShareApiError('invalid_request')
  const answer = await callShareApi<{ link?: unknown }>(LINKS, { method: 'POST', body: JSON.stringify(request) })
  const link = shareLinkOf(answer.link)
  if (!link) throw new ShareApiError('failed')
  return link
}

/** Turns the link off: its visitors' open notes close at once and the URL stops working. */
export async function revokeShareLink(id: string): Promise<void> {
  await callShareApi<{ revoked: boolean }>(`${LINKS}/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
