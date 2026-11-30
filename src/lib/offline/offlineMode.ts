import { clearCache as clearEntriesSnapshot } from '../../../packages/collab-client/src/entriesCache'
import { resolveBrowserBackendKind, resolvePlatformCapabilities } from '../platformCapabilities'
import { assertSharedVaultWritable } from '../sharing/vaultAccess'
import { clearOfflineEdits } from './offlineEdits'
import { CACHE_LOADED_URLS_MESSAGE, CLEAR_OFFLINE_DATA_MESSAGE, deleteTolariaCaches } from './offlineCachePolicy'

/**
 * Page side of offline use on the web (TOL-198, TOL-422): when the service worker registers,
 * what stays blocked while the network is gone (note bodies and new notes go to the offline
 * outbox instead), and wiping offline data when the account leaves.
 * Everything here is inert on desktop: the `offlineRead` capability is only set for the
 * remote (web) backend, and registration also requires the web build.
 */

export const OFFLINE_SERVICE_WORKER_URL = '/service-worker.js'
/** Dispatch on `window` when the user signs out: every offline copy of the vault is deleted. */
export const ACCOUNT_SIGNED_OUT_EVENT = 'tolaria:account-signed-out'
/** Dispatch on `window` when the account is deleted (TOL-199): nothing may stay behind. */
export const ACCOUNT_DELETED_EVENT = 'tolaria:account-deleted'
const REGISTRATION_DELAY_MS = 2000
const CONTROL_TIMEOUT_MS = 10_000

export class OfflineReadOnlyError extends Error {
  constructor(action: string) {
    super(`You are offline, so ${action} is blocked until you reconnect`)
    this.name = 'OfflineReadOnlyError'
  }
}

/** True on the web build talking to a Tolaria server; false on desktop and on demo data. */
export function hasOfflineRead(): boolean {
  return resolvePlatformCapabilities(resolveBrowserBackendKind()).offlineRead
}

/** Web, and the browser reports no network. */
export function isWebOffline(): boolean {
  return hasOfflineRead() && typeof navigator !== 'undefined' && navigator.onLine === false
}

/**
 * Refuses a vault write that the offline outbox does not keep (renames, deletes, properties,
 * attachments) while offline, and any write in a vault shared with the user to view only
 * (TOL-237).
 */
export function assertVaultWritable(action: string): void {
  if (isWebOffline()) throw new OfflineReadOnlyError(action)
  assertSharedVaultWritable(action)
}

export interface OfflineRegistrationEnvironment {
  /** Only the web build emits the service worker file. */
  isWebBuild: boolean
  isTauri: boolean
  window: Window
}

export function shouldRegisterOfflineServiceWorker({ isWebBuild, isTauri, window: win }: OfflineRegistrationEnvironment): boolean {
  if (!isWebBuild || isTauri || !hasOfflineRead()) return false
  return win.isSecureContext && 'serviceWorker' in win.navigator
}

function afterStartup(win: Window, task: () => void): void {
  // The list paints first: registration and the shell precache wait for load, then idle time.
  const schedule = () => {
    if (typeof win.requestIdleCallback === 'function') win.requestIdleCallback(task, { timeout: REGISTRATION_DELAY_MS })
    else win.setTimeout(task, REGISTRATION_DELAY_MS)
  }
  if (win.document.readyState === 'complete') schedule()
  else win.addEventListener('load', schedule, { once: true })
}

function loadedSameOriginUrls(win: Window): string[] {
  const origin = win.location.origin
  const urls = win.performance.getEntriesByType('resource').map((entry) => entry.name)
  return urls.filter((url) => url.startsWith(`${origin}/`))
}

/**
 * Resolves once the worker controls the page, or after a while without it. Files the page
 * loads from then on go through the worker, which caches them itself.
 */
function whenControlled(win: Window): Promise<void> {
  const { serviceWorker } = win.navigator
  if (serviceWorker.controller) return Promise.resolve()
  return new Promise((resolve) => {
    serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true })
    win.setTimeout(resolve, CONTROL_TIMEOUT_MS)
  })
}

async function registerOfflineServiceWorker(win: Window): Promise<void> {
  const { serviceWorker } = win.navigator
  await serviceWorker.register(OFFLINE_SERVICE_WORKER_URL, { scope: '/' })
  const registration = await serviceWorker.ready
  // Files this page loaded before the worker controlled it, so the next offline start has
  // them: listed once it does, so a lazy chunk (the editor's CSS) loaded meanwhile is too.
  await whenControlled(win)
  registration.active?.postMessage({ type: CACHE_LOADED_URLS_MESSAGE, urls: loadedSameOriginUrls(win) })
}

/** Registers the service worker once startup is done. Returns whether it was scheduled. */
export function scheduleOfflineServiceWorkerRegistration(env: OfflineRegistrationEnvironment): boolean {
  if (!shouldRegisterOfflineServiceWorker(env)) return false
  afterStartup(env.window, () => {
    registerOfflineServiceWorker(env.window).catch((error: unknown) => {
      console.warn('[offline] Service worker registration failed:', error)
    })
  })
  return true
}

/**
 * Deletes the cached shell, every account's cached notes and entries, the entries snapshot
 * and the offline outbox.
 */
export async function clearOfflineData(win: Window = window): Promise<void> {
  win.navigator.serviceWorker?.controller?.postMessage({ type: CLEAR_OFFLINE_DATA_MESSAGE })
  const pending: Promise<void>[] = [clearEntriesSnapshot(), clearOfflineEdits()]
  if (win.caches) pending.push(deleteTolariaCaches(win.caches))
  await Promise.all(pending)
}

/** Clears offline data whenever the account signs out or is deleted. Returns the unsubscribe. */
export function clearOfflineDataOnAccountExit(win: Window = window): () => void {
  const clear = () => {
    clearOfflineData(win).catch((error: unknown) => {
      console.warn('[offline] Clearing offline data failed:', error)
    })
  }
  win.addEventListener(ACCOUNT_SIGNED_OUT_EVENT, clear)
  win.addEventListener(ACCOUNT_DELETED_EVENT, clear)
  return () => {
    win.removeEventListener(ACCOUNT_SIGNED_OUT_EVENT, clear)
    win.removeEventListener(ACCOUNT_DELETED_EVENT, clear)
  }
}
