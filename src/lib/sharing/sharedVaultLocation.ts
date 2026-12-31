/**
 * Which vault a page shows, from its address. `/` is the user's own. Someone else's is opened at
 * `/vaults/<vaultId>/` (TOL-237), or at `/links/<token>/` when a note is public (TOL-637); the
 * page talks to `/v1` below that prefix, where the hosted front end mints the access ticket for
 * every request. `/shared` shows no vault: it leads to what was shared with the user.
 */

const SHARED_VAULT_PATH = /^\/vaults\/([A-Za-z0-9_-]{1,64})(?:\/|$)/u
/** The token is the link's id and its signature, with a dot between them. */
const LINK_PATH = /^\/links\/([A-Za-z0-9_.-]{1,128})(?:\/|$)/u
const SHARED_WITH_ME_PATH = /^\/shared\/?$/u

/** The list of everything shared with the user. */
export const SHARED_WITH_ME_HREF = '/shared'

/** The id of the shared vault the page at `pathname` shows, or null for the user's own. */
export function sharedVaultIdFromPath(pathname: string): string | null {
  return SHARED_VAULT_PATH.exec(pathname)?.[1] ?? null
}

/** The token of the public link the page at `pathname` was opened with, or null. */
export function linkTokenFromPath(pathname: string): string | null {
  return LINK_PATH.exec(pathname)?.[1] ?? null
}

/** The prefix the page's vault is served under: `/vaults/<id>`, `/links/<token>`, or `''` for the own one. */
export function vaultBasePath(pathname: string): string {
  const vaultId = sharedVaultIdFromPath(pathname)
  if (vaultId) return `/vaults/${vaultId}`
  const token = linkTokenFromPath(pathname)
  return token ? `/links/${token}` : ''
}

/** The shell's URL for a shared vault, opened on `notePath` when the share is one note. */
export function sharedVaultHref(vaultId: string, notePath: string | null): string {
  const query = notePath ? `?${new URLSearchParams({ note: notePath })}` : ''
  return `/vaults/${encodeURIComponent(vaultId)}/${query}`
}

function currentPathname(): string {
  return typeof window === 'undefined' ? '/' : window.location.pathname
}

/** The shared vault this page shows, or null for the user's own vault. */
export function currentSharedVaultId(): string | null {
  return sharedVaultIdFromPath(currentPathname())
}

/** The prefix of this page's vault; see `vaultBasePath`. */
export function currentVaultBasePath(): string {
  return vaultBasePath(currentPathname())
}

/** True when this page shows someone else's vault, or a note of it. */
export function showsOthersVault(): boolean {
  return currentVaultBasePath() !== ''
}

/** The token of the public link this page was opened with, or null. */
export function currentLinkToken(): string | null {
  return linkTokenFromPath(currentPathname())
}

/** True when this page was opened with a public link: whoever reads it has no account here. */
export function isPublicLinkPage(): boolean {
  return currentLinkToken() !== null
}

/** True for `/shared`, which leads to the notes shared with the user. */
export function isSharedWithMePage(): boolean {
  return SHARED_WITH_ME_PATH.test(currentPathname())
}
