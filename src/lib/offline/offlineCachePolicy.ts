/**
 * Cache naming and request routing for the Tolaria web service worker (TOL-198).
 *
 * Shell assets live in one versioned cache shared by every visitor of the origin: they are
 * the public static bundle. Vault data (`/v1/entries`, `/v1/files/*`) lives in one cache per
 * signed-in account, named after a hash of the server origin and the bearer credential, so a
 * response cached for one account can never be served to another.
 */

export const OFFLINE_CACHE_PREFIX = 'tolaria-web-'
/** Posted to the service worker to delete every cache it keeps. */
export const CLEAR_OFFLINE_DATA_MESSAGE = 'tolaria:clear-offline-data'
/** Posted by the page with the same-origin files it loaded before the worker took over. */
export const CACHE_LOADED_URLS_MESSAGE = 'tolaria:cache-loaded-urls'
const SHELL_CACHE_PREFIX = `${OFFLINE_CACHE_PREFIX}shell-`
const ACCOUNT_CACHE_PREFIX = `${OFFLINE_CACHE_PREFIX}account-`
const ENTRIES_PATH = '/v1/entries'
const FILES_PATH_PREFIX = '/v1/files/'
const API_PATH_PREFIXES = ['/v1/', '/api/']
const ACCOUNT_KEY_HEX_LENGTH = 32
const BUILT_ASSETS_PATH_PREFIX = '/assets/'
const ROOT_FILE_PATTERN = /^\/[\w.-]+\.\w+$/
/** The front's own forms after which nobody may be logged in anymore: logging out, deleting the account. */
const SESSION_END_PATHS = new Set(['/auth/signout', '/account/delete'])

/** Most recently opened notes kept per account, plus the entries list. */
export const MAX_CACHED_ACCOUNT_RESPONSES = 200

export type OfflineRequestRoute = 'navigation' | 'shell-asset' | 'account-data' | 'session-end' | 'bypass'

export function shellCacheName(version: string): string {
  return `${SHELL_CACHE_PREFIX}${version}`
}

export function accountCacheName(accountKey: string): string {
  return `${ACCOUNT_CACHE_PREFIX}${accountKey}`
}

export function isTolariaCacheName(name: string): boolean {
  return name.startsWith(OFFLINE_CACHE_PREFIX)
}

export function isStaleShellCacheName(name: string, currentVersion: string): boolean {
  return name.startsWith(SHELL_CACHE_PREFIX) && name !== shellCacheName(currentVersion)
}

function isApiUrl({ pathname }: URL): boolean {
  return API_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

function isOfflineReadablePath(url: URL): boolean {
  if (url.search) return false
  return url.pathname === ENTRIES_PATH || url.pathname.startsWith(FILES_PATH_PREFIX)
}

/** Files of the static bundle: hashed build output, and root files like the manifest and icons. */
function isShellFileUrl({ pathname }: URL): boolean {
  return pathname.startsWith(BUILT_ASSETS_PATH_PREFIX) || ROOT_FILE_PATTERN.test(pathname)
}

function routeApiRequest(request: Request, url: URL): OfflineRequestRoute {
  if (!request.headers.has('authorization')) return 'bypass'
  return isOfflineReadablePath(url) ? 'account-data' : 'bypass'
}

/** A form on one of the front's own pages that may end the session (TOL-646). The app's own log-out clears up by itself. */
function mayEndSession({ method, mode }: Request, url: URL): boolean {
  return method === 'POST' && mode === 'navigate' && SESSION_END_PATHS.has(url.pathname)
}

/** Decides how the service worker answers a request; `bypass` means it does not touch it. */
export function routeOfflineRequest(request: Request, scopeOrigin: string): OfflineRequestRoute {
  const url = new URL(request.url)
  if (url.origin === scopeOrigin && mayEndSession(request, url)) return 'session-end'
  if (request.method !== 'GET') return 'bypass'
  if (isApiUrl(url)) return routeApiRequest(request, url)
  if (url.origin !== scopeOrigin) return 'bypass'
  if (request.mode === 'navigate') return 'navigation'
  return isShellFileUrl(url) ? 'shell-asset' : 'bypass'
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A stable, non-reversible key for the account behind a request's bearer credential. */
export async function accountKeyFor(subtle: SubtleCrypto, request: Request): Promise<string | null> {
  const authorization = request.headers.get('authorization')
  if (!authorization) return null
  const identity = new TextEncoder().encode(`${new URL(request.url).origin}\n${authorization}`)
  const digest = await subtle.digest('SHA-256', identity)
  return toHex(digest).slice(0, ACCOUNT_KEY_HEX_LENGTH)
}

/** Drops the oldest entries so the cache keeps at most `limit` responses. */
export async function trimCache(cache: Cache, limit: number): Promise<void> {
  const keys = await cache.keys()
  const excess = keys.slice(0, Math.max(0, keys.length - limit))
  await Promise.all(excess.map((key) => cache.delete(key)))
}

/** Deletes the cached notes of every account but the one whose credential `own` carries (TOL-646). */
export async function deleteOtherAccountCaches({ caches, crypto }: Pick<Window, 'caches' | 'crypto'>, own: Request): Promise<void> {
  const kept = accountCacheName((await accountKeyFor(crypto.subtle, own)) ?? '')
  const names = await caches.keys()
  const others = names.filter((name) => name.startsWith(ACCOUNT_CACHE_PREFIX) && name !== kept)
  await Promise.all(others.map((name) => caches.delete(name)))
}

/** Deletes every cache this app created: the shell and all account caches. */
export async function deleteTolariaCaches(cacheStorage: CacheStorage): Promise<void> {
  const names = await cacheStorage.keys()
  await Promise.all(names.filter(isTolariaCacheName).map((name) => cacheStorage.delete(name)))
}
