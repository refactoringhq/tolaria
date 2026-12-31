import { clearCache } from '../../../packages/collab-client/src/entriesCache'
import { accountOf } from '../account/accountGuards'
import type { Account } from '../account/accountTypes'
import { deleteOutboxOf } from './offlineEditDatabase'
import {
  accountCacheName,
  CLEAR_OFFLINE_DATA_MESSAGE,
  accountKeyFor,
  CACHE_LOADED_URLS_MESSAGE,
  deleteTolariaCaches,
  isStaleShellCacheName,
  MAX_CACHED_ACCOUNT_RESPONSES,
  routeOfflineRequest,
  shellCacheName,
  trimCache,
} from './offlineCachePolicy'
import { forgetOwnVault } from './ownVaultData'

/**
 * The Tolaria web service worker (TOL-198), written against a minimal scope interface so it
 * runs unchanged in the browser and in unit tests. Hand-written on purpose: no Workbox.
 *
 * - Shell: `/` opens from the device and is renewed behind it. Other page loads go to the
 *   network, with the cached shell as the offline fallback. Other same-origin files are
 *   cache-first (built assets are content-hashed).
 * - Vault data: the entries list and note files are network-first and fall back, offline,
 *   to the cache of the account that sent the request. Nothing else under `/v1` or `/api`
 *   is cached, and no write of a note is ever intercepted, so nothing can be queued here.
 * - Logging out on one of the front's own pages (TOL-646): the form passes through, and once
 *   nobody is logged in anymore, everything of that person leaves the browser. The same goes for
 *   what is kept of somebody's own vault once they have deleted it there (TOL-676).
 */

const SHELL_FALLBACK_URL = '/'
/** The app's page under its own name: at `/` the front may answer with another page (TOL-646). */
const SHELL_PAGE_URL = '/index.html'
const ACCOUNT_URL = '/api/account'
const MAX_REPORTED_URLS = 500
/**
 * Servers answer with `Vary: Origin`, and a module script sends `Origin` while the precache
 * did not, so a strict match would miss every file. Shell files are content-addressed and
 * account caches are already one per credential, so the stored copy is the right one.
 */
const MATCH_OPTIONS: CacheQueryOptions = { ignoreVary: true }

interface WaitUntilEvent {
  waitUntil(promise: Promise<unknown>): void
}

interface OfflineFetchEvent extends WaitUntilEvent {
  readonly request: Request
  respondWith(response: Promise<Response>): void
}

interface OfflineMessageEvent extends WaitUntilEvent {
  readonly data: unknown
}

export interface OfflineServiceWorkerScope {
  readonly caches: CacheStorage
  readonly crypto: Crypto
  readonly location: { readonly origin: string }
  readonly clients: { claim(): Promise<void> }
  fetch(request: Request | string): Promise<Response>
  skipWaiting(): Promise<void>
  addEventListener(type: 'install' | 'activate', listener: (event: WaitUntilEvent) => void): void
  addEventListener(type: 'fetch', listener: (event: OfflineFetchEvent) => void): void
  addEventListener(type: 'message', listener: (event: OfflineMessageEvent) => void): void
}

export interface OfflineServiceWorkerOptions {
  /** Changes with every build, so a deploy replaces the cached shell. */
  version: string
  /** Same-origin URLs the first paint needs, cached on install. */
  precacheUrls: readonly string[]
}

function isCacheableShellResponse(response: Response): boolean {
  return response.ok && (response.type === 'basic' || response.type === 'default')
}

/** One cached copy per page, whatever its query: `/?note=a`, `/index.html` and `/` share the shell. */
function navigationCacheKey({ url }: Pick<Request, 'url'>): string {
  const { pathname } = new URL(url)
  return pathname === '/index.html' ? SHELL_FALLBACK_URL : pathname
}

/** The versioned shell cache, opened once per worker instead of once per request. */
interface ShellStore {
  /** What an offline start needs: the app's page and the files of its first paint. */
  readonly urls: readonly string[]
  open(): Promise<Cache>
  forget(): void
}

function createShellStore(scope: OfflineServiceWorkerScope, { version, precacheUrls }: OfflineServiceWorkerOptions): ShellStore {
  let opened: Promise<Cache> | null = null
  return {
    urls: [SHELL_FALLBACK_URL, ...precacheUrls],
    open: () => {
      opened ??= scope.caches.open(shellCacheName(version))
      return opened
    },
    forget: () => {
      opened = null
    },
  }
}

/**
 * A shell file as this browser gets it: with its cookies, which Cloudflare Access asks for. An
 * answer that led to another page is left out.
 */
async function fetchShellFile(scope: OfflineServiceWorkerScope, url: string): Promise<Response | null> {
  const address = new URL(url === SHELL_FALLBACK_URL ? SHELL_PAGE_URL : url, scope.location.origin)
  const response = await scope.fetch(new Request(address, { credentials: 'same-origin' }))
  if (!isCacheableShellResponse(response)) return null
  if (!response.redirected) return response
  if (navigationCacheKey(response) !== url) return null
  // A page load takes no redirected answer, so it is stored as a plain one.
  return new Response(await response.blob(), { status: response.status, headers: response.headers })
}

async function cacheShellUrls(scope: OfflineServiceWorkerScope, shell: ShellStore, urls: readonly string[]): Promise<void> {
  const cache = await shell.open()
  await Promise.all(urls.map(async (url) => {
    try {
      if (await cache.match(url, MATCH_OPTIONS)) return
      const response = await fetchShellFile(scope, url)
      if (response) await cache.put(url, response)
    } catch {
      // A missing file must not fail the install; it is cached on first use instead.
    }
  }))
}

/** Keeps only same-origin shell files: never an API response, never another origin. */
export function reportedShellUrls(urls: unknown, scopeOrigin: string): string[] {
  if (!Array.isArray(urls)) return []
  return urls
    .filter((url): url is string => typeof url === 'string')
    .slice(0, MAX_REPORTED_URLS)
    .filter((url) => {
      try {
        return routeOfflineRequest(new Request(url), scopeOrigin) === 'shell-asset'
      } catch {
        return false
      }
    })
}

async function dropStaleShells(scope: OfflineServiceWorkerScope, version: string): Promise<void> {
  const names = await scope.caches.keys()
  await Promise.all(names.filter((name) => isStaleShellCacheName(name, version)).map((name) => scope.caches.delete(name)))
}

/** Cache-first: the shell opens instantly, and a new build arrives with the next worker. */
async function respondWithNavigation(scope: OfflineServiceWorkerScope, shell: ShellStore, request: Request): Promise<Response> {
  const cache = await shell.open()
  const cached = await cache.match(navigationCacheKey(request), MATCH_OPTIONS)
  if (cached) return cached
  try {
    return await scope.fetch(request)
  } catch (error) {
    const fallback = await cache.match(SHELL_FALLBACK_URL, MATCH_OPTIONS)
    if (fallback) return fallback
    throw error
  }
}

/** Cache-first: built files are content-hashed, so a cached copy never goes stale. */
async function respondWithShellAsset(scope: OfflineServiceWorkerScope, shell: ShellStore, event: OfflineFetchEvent): Promise<Response> {
  const cache = await shell.open()
  const cached = await cache.match(event.request, MATCH_OPTIONS)
  if (cached) return cached
  const response = await scope.fetch(event.request)
  if (isCacheableShellResponse(response)) event.waitUntil(cache.put(event.request, response.clone()))
  return response
}

async function storeAccountResponse(scope: OfflineServiceWorkerScope, cacheName: string, url: string, response: Response): Promise<void> {
  const cache = await scope.caches.open(cacheName)
  // Re-inserting moves the note to the most recent end, so trimming drops the oldest ones.
  // The key is the bare URL: the bearer credential is never written to the cache.
  await cache.delete(url)
  await cache.put(url, response)
  await trimCache(cache, MAX_CACHED_ACCOUNT_RESPONSES)
}

async function readAccountResponse(scope: OfflineServiceWorkerScope, cacheName: string, url: string): Promise<Response | undefined> {
  if (!(await scope.caches.has(cacheName))) return undefined
  const cache = await scope.caches.open(cacheName)
  return cache.match(url, MATCH_OPTIONS)
}

function isRevokedAccountResponse(response: Response): boolean {
  return response.status === 401 || response.status === 403
}

async function respondWithAccountData(scope: OfflineServiceWorkerScope, event: OfflineFetchEvent): Promise<Response> {
  const { request } = event
  const accountKey = await accountKeyFor(scope.crypto.subtle, request)
  if (!accountKey) return scope.fetch(request)
  const cacheName = accountCacheName(accountKey)
  try {
    const response = await scope.fetch(request)
    if (response.ok) event.waitUntil(storeAccountResponse(scope, cacheName, request.url, response.clone()))
    else if (isRevokedAccountResponse(response)) event.waitUntil(scope.caches.delete(cacheName))
    return response
  } catch (error) {
    const cached = await readAccountResponse(scope, cacheName, request.url)
    if (cached) return cached
    throw error
  }
}

/** Who is logged in here, with their vault: null for nobody, undefined while the front can't say. */
function sessionAccount(scope: OfflineServiceWorkerScope): Promise<Account | null | undefined> {
  const question = new Request(new URL(ACCOUNT_URL, scope.location.origin), { credentials: 'same-origin' })
  return scope.fetch(question).then(async (response) => {
    if (response.status === 401) return null
    return response.ok ? accountOf(await response.json()) : undefined
  }).catch(() => undefined)
}

async function forgetOnceGone(scope: OfflineServiceWorkerScope, shell: ShellStore, person: string): Promise<void> {
  const now = await sessionAccount(scope)
  if (now === undefined || now?.user?.id === person) return
  shell.forget()
  await Promise.allSettled([deleteTolariaCaches(scope.caches), clearCache(), deleteOutboxOf(person)])
}

/** Passes the form on; when it ended the session, that person's notes leave this browser. */
async function respondWithSessionEnd(scope: OfflineServiceWorkerScope, shell: ShellStore, event: OfflineFetchEvent): Promise<Response> {
  const person = (await sessionAccount(scope))?.user?.id
  const response = await scope.fetch(event.request)
  if (person) event.waitUntil(forgetOnceGone(scope, shell, person))
  return response
}

async function forgetVaultOnceGone(scope: OfflineServiceWorkerScope, person: string, vault: string): Promise<void> {
  const now = await sessionAccount(scope)
  // Whoever else is logged in by now: the app clears away what isn't theirs when it starts.
  if (now?.user?.id !== person || now.vault?.id === vault) return
  await forgetOwnVault(person, scope.caches)
}

/** Passes the form on; when it deleted the vault, that vault's notes leave this browser. */
async function respondWithVaultEnd(scope: OfflineServiceWorkerScope, event: OfflineFetchEvent): Promise<Response> {
  const before = await sessionAccount(scope)
  const response = await scope.fetch(event.request)
  if (before?.user && before.vault) event.waitUntil(forgetVaultOnceGone(scope, before.user.id, before.vault.id))
  return response
}

function respondTo(scope: OfflineServiceWorkerScope, shell: ShellStore, event: OfflineFetchEvent): Promise<Response> | null {
  switch (routeOfflineRequest(event.request, scope.location.origin)) {
    case 'navigation': return respondWithNavigation(scope, shell, event.request)
    case 'shell-asset': return respondWithShellAsset(scope, shell, event)
    case 'account-data': return respondWithAccountData(scope, event)
    case 'session-end': return respondWithSessionEnd(scope, shell, event)
    case 'vault-end': return respondWithVaultEnd(scope, event)
    default: return null
  }
}

function messageType(data: unknown): unknown {
  return typeof data === 'object' && data !== null ? Reflect.get(data, 'type') : undefined
}

function handleMessage(scope: OfflineServiceWorkerScope, shell: ShellStore, event: OfflineMessageEvent): void {
  const type = messageType(event.data)
  if (type === CLEAR_OFFLINE_DATA_MESSAGE) {
    shell.forget()
    event.waitUntil(deleteTolariaCaches(scope.caches))
  }
  if (type === CACHE_LOADED_URLS_MESSAGE) {
    const urls = reportedShellUrls(Reflect.get(event.data as object, 'urls'), scope.location.origin)
    // The app's own files, too: an earlier clean-up may have taken them.
    event.waitUntil(cacheShellUrls(scope, shell, [...shell.urls, ...urls]))
  }
}

export function installOfflineServiceWorker(scope: OfflineServiceWorkerScope, options: OfflineServiceWorkerOptions): void {
  const shell = createShellStore(scope, options)
  scope.addEventListener('install', (event) => {
    event.waitUntil(cacheShellUrls(scope, shell, shell.urls).then(() => scope.skipWaiting()))
  })
  scope.addEventListener('activate', (event) => {
    event.waitUntil(dropStaleShells(scope, options.version).then(() => scope.clients.claim()))
  })
  scope.addEventListener('fetch', (event) => {
    const response = respondTo(scope, shell, event)
    if (response) event.respondWith(response)
  })
  scope.addEventListener('message', (event) => handleMessage(scope, shell, event))
}
