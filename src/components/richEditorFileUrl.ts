import { hasRemoteVault } from '../lib/vaultBackend'
import { webAttachmentPath } from '../utils/vaultAttachments'

export type RichEditorFileUrlResolver = (url: string) => Promise<string>

/** Shows nothing, so a picture with this address says that it can't be shown. */
const NOTHING_TO_SHOW = 'data:,'

/** The preview of a PDF asks whether its file came. BlockNote's pictures and players don't. */
function asksWhetherItCame(path: string): boolean {
  return /\.pdf$/iu.test(path)
}

/** A vault attachment is fetched with the session's token, in code loaded only then. */
async function resolveRemoteFileUrl(url: string): Promise<string> {
  const path = webAttachmentPath({ url })
  if (!path) return url
  try {
    const { resolveRemoteAttachmentUrl } = await import('../lib/remoteAttachments')
    return await resolveRemoteAttachmentUrl(url)
  } catch (error) {
    if (asksWhetherItCame(path)) throw error
    return NOTHING_TO_SHOW
  }
}

/**
 * BlockNote's `resolveFileUrl` (TOL-204): only a Tolaria remote needs one, because its
 * attachments need the token. Desktop and the mock browser get none, so BlockNote keeps
 * showing and opening their URLs directly, exactly as before.
 */
export function richEditorFileUrlResolver(): RichEditorFileUrlResolver | undefined {
  return hasRemoteVault() ? resolveRemoteFileUrl : undefined
}
