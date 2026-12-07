import { isVaultId } from './shareListGuards'
import { callShareApi, ShareApiError } from './sharesApi'
import { isNotePath, isShareLink, LINK_ROLES, type LinkRole, type ShareLink } from './shareRecords'

export { isShareLink, LINK_ROLES, type LinkRole, type ShareLink } from './shareRecords'

/** The public links of the share API (TOL-431): `/api/shares/links` on the page's own origin. */
const LINKS = '/api/shares/links'

export interface ShareLinkRequest {
  vaultId: string
  /** The note the link opens. */
  path: string
  role: LinkRole
}

function isShareLinkRequest({ vaultId, path, role }: ShareLinkRequest): boolean {
  return isVaultId(vaultId) && isNotePath(path) && LINK_ROLES.includes(role)
}

/** Turns the note's link on, or changes what it allows; visitors with it open get the new role at once. */
export async function setShareLink(request: ShareLinkRequest): Promise<ShareLink> {
  if (!isShareLinkRequest(request)) throw new ShareApiError('invalid_request')
  const { link } = await callShareApi<{ link?: unknown }>(LINKS, { method: 'PUT', body: JSON.stringify(request) })
  if (!isShareLink(link)) throw new ShareApiError('failed')
  return link
}

/** Turns the link off: its visitors' open notes close at once and the URL stops working. */
export async function revokeShareLink(id: string): Promise<void> {
  await callShareApi<{ revoked: boolean }>(`${LINKS}/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
