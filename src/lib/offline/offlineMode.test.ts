import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearCache as clearEntriesSnapshot, clearOtherCaches } from '../../../packages/collab-client/src/entriesCache'
import { leaveHostedFront, NORA, openHostedFront, setAccountCookie } from '../account/account.testUtils'
import { resetAccountForTests } from '../account/accountStore'
import { accountCacheName, accountKeyFor, CACHE_LOADED_URLS_MESSAGE, CLEAR_OFFLINE_DATA_MESSAGE, shellCacheName } from './offlineCachePolicy'
import {
  ACCOUNT_DELETED_EVENT,
  ACCOUNT_SIGNED_OUT_EVENT,
  assertVaultWritable,
  clearOfflineData,
  clearOfflineDataOnAccountExit,
  hasOfflineRead,
  isWebDisconnected,
  isWebOffline,
  LoggedOutReadOnlyError,
  OFFLINE_SERVICE_WORKER_URL,
  OfflineReadOnlyError,
  scheduleOfflineServiceWorkerRegistration,
  scheduleOthersCleanup,
  shouldRegisterOfflineServiceWorker,
} from './offlineMode'
import { FakeCacheStorage } from './fakeCacheStorage.testUtils'
import { resetVaultAccessForTests, ViewOnlyAccessError } from '../sharing/vaultAccess'

vi.mock('../../../packages/collab-client/src/entriesCache', async (original) => ({
  ...(await original<object>()),
  clearCache: vi.fn(async () => {}),
  clearOtherCaches: vi.fn(async () => {}),
}))

type RemoteWindow = Window & { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

function useRemoteServer(): void {
  const remote = window as RemoteWindow
  remote.TOLARIA_REMOTE_URL = 'https://server.test'
  remote.TOLARIA_REMOTE_TOKEN = 'token'
}

function setOnline(onLine: boolean): void {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(onLine)
}

interface FakeWindowOptions {
  secure?: boolean
  serviceWorker?: boolean
  readyState?: DocumentReadyState
  idle?: boolean
  /** The worker already controls the page. */
  controlled?: boolean
  /** `setTimeout` runs its task at once; otherwise never. */
  timers?: boolean
}

const FAKE_WINDOW_DEFAULTS: Required<FakeWindowOptions> = {
  secure: true,
  serviceWorker: true,
  readyState: 'complete',
  idle: true,
  controlled: true,
  timers: true,
}

function fakeContainer(controlled: boolean, postToController: () => void) {
  const postToActive = vi.fn()
  const containerEvents = new EventTarget()
  const container = {
    register: vi.fn(async () => ({})),
    ready: Promise.resolve({ active: { postMessage: postToActive } }),
    controller: controlled ? { postMessage: postToController } : null,
    addEventListener: containerEvents.addEventListener.bind(containerEvents),
    dispatchEvent: containerEvents.dispatchEvent.bind(containerEvents),
  }
  return { container, postToActive }
}

/** Idle callbacks and timers that run at once, or never. */
function fakeScheduling(idle: boolean, timers: boolean) {
  const runNow = (task: () => void) => {
    task()
    return 1
  }
  return {
    requestIdleCallback: idle ? runNow : undefined,
    setTimeout: timers ? runNow : () => 1,
  }
}

function createFakeWindow(options: FakeWindowOptions = {}) {
  const { secure, serviceWorker, readyState, idle, controlled, timers } = { ...FAKE_WINDOW_DEFAULTS, ...options }
  const caches = new FakeCacheStorage()
  const postToController = vi.fn()
  const listeners = new EventTarget()
  const { container, postToActive } = fakeContainer(controlled, postToController)
  const win = {
    isSecureContext: secure,
    navigator: serviceWorker ? { serviceWorker: container } : {},
    document: { readyState },
    location: { origin: 'https://tolaria.test' },
    performance: {
      getEntriesByType: () => [{ name: 'https://tolaria.test/assets/main.js' }, { name: 'https://cdn.test/font.woff2' }],
    },
    caches: caches.asCacheStorage(),
    crypto: globalThis.crypto,
    ...fakeScheduling(idle, timers),
    addEventListener: listeners.addEventListener.bind(listeners),
    removeEventListener: listeners.removeEventListener.bind(listeners),
    dispatchEvent: listeners.dispatchEvent.bind(listeners),
  }
  return { win: win as unknown as Window, caches, container, postToActive, postToController }
}

/** Lets pending promise chains run: a timer fires only after every queued microtask. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  vi.mocked(clearEntriesSnapshot).mockClear()
})

afterEach(() => {
  const remote = window as RemoteWindow
  delete remote.TOLARIA_REMOTE_URL
  delete remote.TOLARIA_REMOTE_TOKEN
  vi.restoreAllMocks()
})

describe('offline read-only gate', () => {
  it('stays off on desktop and on demo data, even offline', () => {
    setOnline(false)
    expect(hasOfflineRead()).toBe(false)
    expect(isWebOffline()).toBe(false)
    expect(() => assertVaultWritable('saving')).not.toThrow()
  })

  it('blocks vault writes on the web while offline', () => {
    useRemoteServer()
    setOnline(false)
    expect(isWebOffline()).toBe(true)
    expect(() => assertVaultWritable('saving changes')).toThrow(OfflineReadOnlyError)
  })

  it('blocks vault writes once the session has ended, with a network, too (TOL-639)', () => {
    openHostedFront()
    setOnline(true)
    resetAccountForTests({ status: 'ready', account: NORA })
    expect(isWebDisconnected()).toBe(false)
    expect(() => assertVaultWritable('saving changes')).not.toThrow()

    resetAccountForTests({ status: 'logged_out', account: NORA })
    expect(isWebOffline()).toBe(false)
    expect(isWebDisconnected()).toBe(true)
    expect(() => assertVaultWritable('saving changes')).toThrow(LoggedOutReadOnlyError)
    resetAccountForTests()
    leaveHostedFront()
  })

  it('lets writes through on the web while online', () => {
    useRemoteServer()
    setOnline(true)
    expect(hasOfflineRead()).toBe(true)
    expect(() => assertVaultWritable('saving changes')).not.toThrow()
  })

  it('blocks vault writes in a vault shared with the user to view (TOL-237)', () => {
    useRemoteServer()
    setOnline(true)
    resetVaultAccessForTests({ kind: 'shared', access: { subject: 'u_1', grants: [{ scope: '*', role: 'viewer' }] } })
    expect(() => assertVaultWritable('creating a note')).toThrow(ViewOnlyAccessError)

    resetVaultAccessForTests({ kind: 'shared', access: { subject: 'u_1', grants: [{ scope: 'a.md', role: 'editor' }] } })
    expect(() => assertVaultWritable('editing properties')).not.toThrow()
    resetVaultAccessForTests()
  })
})

describe('service worker registration', () => {
  it.each([
    ['outside the web build', { isWebBuild: false, isTauri: false }, {}],
    ['in Tauri', { isWebBuild: true, isTauri: true }, {}],
    ['without a secure context', { isWebBuild: true, isTauri: false }, { secure: false }],
    ['without service workers', { isWebBuild: true, isTauri: false }, { serviceWorker: false }],
  ])('is skipped %s', (_label, env, windowOptions) => {
    useRemoteServer()
    const { win } = createFakeWindow(windowOptions)
    expect(shouldRegisterOfflineServiceWorker({ ...env, window: win })).toBe(false)
  })

  it('is skipped on demo data, like the desktop browser harness', () => {
    const { win, container } = createFakeWindow()
    expect(scheduleOfflineServiceWorkerRegistration({ isWebBuild: true, isTauri: false, window: win })).toBe(false)
    expect(container.register).not.toHaveBeenCalled()
  })

  it('registers once the page is idle and hands over the files it already loaded', async () => {
    useRemoteServer()
    const { win, container, postToActive } = createFakeWindow()
    expect(scheduleOfflineServiceWorkerRegistration({ isWebBuild: true, isTauri: false, window: win })).toBe(true)
    await settle()
    expect(container.register).toHaveBeenCalledWith(OFFLINE_SERVICE_WORKER_URL, { scope: '/' })
    expect(postToActive).toHaveBeenCalledWith({ type: CACHE_LOADED_URLS_MESSAGE, urls: ['https://tolaria.test/assets/main.js'] })
  })

  it('hands over the loaded files only once the worker controls the page (TOL-422)', async () => {
    useRemoteServer()
    const { win, container, postToActive } = createFakeWindow({ controlled: false, timers: false })
    scheduleOfflineServiceWorkerRegistration({ isWebBuild: true, isTauri: false, window: win })
    await settle()
    expect(container.register).toHaveBeenCalled()
    expect(postToActive).not.toHaveBeenCalled()

    container.dispatchEvent(new Event('controllerchange'))
    await settle()
    expect(postToActive).toHaveBeenCalledWith({ type: CACHE_LOADED_URLS_MESSAGE, urls: ['https://tolaria.test/assets/main.js'] })
  })

  it('hands over a file still loading when the worker took control, once it has loaded (TOL-422)', async () => {
    useRemoteServer()
    const { win, postToActive } = createFakeWindow()
    let report: (entries: { name: string; startTime: number }[]) => void = () => {}
    Object.assign(win, {
      PerformanceObserver: class {
        constructor(callback: (list: { getEntries: () => unknown[] }) => void) {
          report = (entries) => callback({ getEntries: () => entries })
        }
        observe() {}
        disconnect() {}
      },
    })
    Object.assign(win.performance, { now: () => 100 })
    scheduleOfflineServiceWorkerRegistration({ isWebBuild: true, isTauri: false, window: win })
    await settle()

    report([
      { name: 'https://tolaria.test/assets/Editor.js', startTime: 90 },
      { name: 'https://tolaria.test/assets/later.js', startTime: 150 },
      { name: 'https://cdn.test/font.woff2', startTime: 10 },
    ])

    expect(postToActive).toHaveBeenLastCalledWith({ type: CACHE_LOADED_URLS_MESSAGE, urls: ['https://tolaria.test/assets/Editor.js'] })
    report([{ name: 'https://tolaria.test/assets/later.js', startTime: 150 }])
    expect(postToActive).toHaveBeenCalledTimes(2)
  })

  it('still hands over the loaded files when the worker never takes control', async () => {
    useRemoteServer()
    const { win, postToActive } = createFakeWindow({ controlled: false })
    scheduleOfflineServiceWorkerRegistration({ isWebBuild: true, isTauri: false, window: win })
    await settle()
    expect(postToActive).toHaveBeenCalledTimes(1)
  })

  it('waits for the load event before registering', async () => {
    useRemoteServer()
    const { win, container } = createFakeWindow({ readyState: 'loading', idle: false })
    scheduleOfflineServiceWorkerRegistration({ isWebBuild: true, isTauri: false, window: win })
    await settle()
    expect(container.register).not.toHaveBeenCalled()
    win.dispatchEvent(new Event('load'))
    await settle()
    expect(container.register).toHaveBeenCalled()
  })

  it('reports a failed registration without throwing', async () => {
    useRemoteServer()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { win, container } = createFakeWindow()
    container.register.mockRejectedValueOnce(new Error('denied'))
    scheduleOfflineServiceWorkerRegistration({ isWebBuild: true, isTauri: false, window: win })
    await settle()
    expect(warn).toHaveBeenCalledWith('[offline] Service worker registration failed:', expect.any(Error))
  })
})

describe('clearing offline data', () => {
  async function seededWindow() {
    const fake = createFakeWindow()
    await fake.caches.open(shellCacheName('v1'))
    await fake.caches.open(accountCacheName('alice'))
    await fake.caches.open(accountCacheName('bob'))
    await fake.caches.open('another-app')
    return fake
  }

  it('deletes every cached account, the shell and the entries snapshot', async () => {
    const { win, caches, postToController } = await seededWindow()
    await clearOfflineData(win)
    expect(await caches.keys()).toEqual(['another-app'])
    expect(postToController).toHaveBeenCalledWith({ type: CLEAR_OFFLINE_DATA_MESSAGE })
    expect(clearEntriesSnapshot).toHaveBeenCalled()
  })

  it.each([ACCOUNT_SIGNED_OUT_EVENT, ACCOUNT_DELETED_EVENT])('runs on %s', async (eventName) => {
    const { win, caches } = await seededWindow()
    clearOfflineDataOnAccountExit(win)
    win.dispatchEvent(new Event(eventName))
    await settle()
    expect(await caches.keys()).toEqual(['another-app'])
    expect(clearEntriesSnapshot).toHaveBeenCalled()
  })

  it('stops listening once unsubscribed', async () => {
    const { win, caches } = await seededWindow()
    clearOfflineDataOnAccountExit(win)()
    win.dispatchEvent(new Event(ACCOUNT_SIGNED_OUT_EVENT))
    await settle()
    expect(await caches.keys()).toHaveLength(4)
  })

  it('reports a failed clear without throwing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(clearEntriesSnapshot).mockRejectedValueOnce(new Error('blocked'))
    const { win } = await seededWindow()
    clearOfflineDataOnAccountExit(win)
    win.dispatchEvent(new Event(ACCOUNT_DELETED_EVENT))
    await settle()
    expect(warn).toHaveBeenCalledWith('[offline] Clearing offline data failed:', expect.any(Error))
  })
})

describe('what other people of this browser had cached (TOL-646)', () => {
  beforeEach(() => {
    vi.mocked(clearOtherCaches).mockReset().mockResolvedValue(undefined)
    openHostedFront()
    resetAccountForTests()
  })

  afterEach(() => {
    leaveHostedFront()
    resetAccountForTests()
  })

  /** The browser with Nora's and Omar's cached notes, as `cookie` names who uses it now. */
  async function startAs(cookie: string | null) {
    setAccountCookie(cookie)
    const fake = createFakeWindow()
    const cacheOf = async (person: string) => {
      const request = new Request('https://front.test/v1/entries', { headers: { authorization: `Bearer via-front:${person}` } })
      return accountCacheName((await accountKeyFor(globalThis.crypto.subtle, request)) ?? '')
    }
    const [nora, omar] = [await cacheOf('u_nora'), await cacheOf('u_omar')]
    for (const name of [shellCacheName('v1'), nora, omar]) await fake.caches.open(name)
    scheduleOthersCleanup(fake.win)
    await vi.waitFor(async () => expect(await fake.caches.keys()).toHaveLength(cookie ? 2 : 3))
    return { left: await fake.caches.keys(), nora, omar }
  }

  it("goes once the app has started, and one's own stays", async () => {
    const { left, omar } = await startAs('u_omar')
    expect(left).toEqual([shellCacheName('v1'), omar])
    expect(clearOtherCaches).toHaveBeenCalledWith('u_omar')
  })

  it('goes at once where everybody has logged out, because that page only leads to the log-in', async () => {
    setAccountCookie('none')
    const { win, caches } = createFakeWindow({ readyState: 'loading' })
    await caches.open(accountCacheName('nora'))
    scheduleOthersCleanup(win)
    await vi.waitFor(async () => expect(await caches.keys()).toEqual([]))
    expect(clearOtherCaches).toHaveBeenCalledWith('none')
  })

  it('waits until the app has started while somebody uses it', async () => {
    setAccountCookie('u_omar')
    scheduleOthersCleanup(createFakeWindow({ readyState: 'loading' }).win)
    await settle()
    expect(clearOtherCaches).not.toHaveBeenCalled()
  })

  it('stays while nothing says who is here', async () => {
    const { left, nora, omar } = await startAs(null)
    expect(left).toEqual([shellCacheName('v1'), nora, omar])
    expect(clearOtherCaches).not.toHaveBeenCalled()
  })

  it('reports what could not be deleted', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(clearOtherCaches).mockRejectedValue(new Error('blocked'))
    setAccountCookie('u_omar')
    scheduleOthersCleanup(createFakeWindow().win)
    await settle()
    expect(warn).toHaveBeenCalledWith('[offline] Clearing what others cached failed:', expect.any(Error))
  })
})
