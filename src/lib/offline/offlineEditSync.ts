import { offlineEdits, subscribeOfflineEdits } from './offlineEdits'
import { type OfflineReplayOptions, replayOfflineEdits } from './offlineEditReplay'

/**
 * When the outbox is sent (TOL-422): at startup and whenever the browser reports the network
 * back or something else gives it a chance, then again after a delay while something could not
 * be sent, and soon after an edit is kept while connected (a note that still waits for its
 * replay keeps queueing).
 */

export interface OfflineEditSyncOptions extends OfflineReplayOptions {
  window: Window
  /** Whether anything can reach the server right now; the browser's word when absent. */
  isConnected?: () => boolean
  /** Calls back when edits that waited for something else than the network may go. Returns the stop. */
  onChance?: (listener: () => void) => () => void
  retryMs?: number
  settleMs?: number
}

const RETRY_MS = 15_000
const SETTLE_MS = 1_000

/** Everything left is up to open documents, and `onChance` tells when they have sent it. */
function onlyWaits(waiting: readonly string[]): boolean {
  return offlineEdits().every(({ path }) => waiting.includes(path))
}

export function startOfflineEditSync({
  window: win,
  isConnected = () => win.navigator.onLine !== false,
  onChance = () => () => {},
  retryMs = RETRY_MS,
  settleMs = SETTLE_MS,
  ...replay
}: OfflineEditSyncOptions): () => void {
  let running = false
  let again = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const schedule = (delay: number) => {
    clearTimeout(timer)
    timer = setTimeout(run, delay)
  }

  async function run(): Promise<void> {
    if (!isConnected()) return
    if (running) {
      again = true
      return
    }
    running = true
    try {
      const { complete, waiting } = await replayOfflineEdits(replay)
      if (!complete) schedule(retryMs)
      else if (onlyWaits(waiting)) clearTimeout(timer)
    } finally {
      running = false
    }
    if (again) {
      again = false
      void run()
    }
  }

  const onOnline = () => void run()
  const onOtherChance = () => {
    if (offlineEdits().length > 0) void run()
  }
  const onKept = () => {
    if (offlineEdits().length > 0) schedule(settleMs)
  }
  win.addEventListener('online', onOnline)
  const unsubscribe = subscribeOfflineEdits(onKept)
  const unsubscribeChances = onChance(onOtherChance)
  void run()
  return () => {
    clearTimeout(timer)
    win.removeEventListener('online', onOnline)
    unsubscribe()
    unsubscribeChances()
  }
}
