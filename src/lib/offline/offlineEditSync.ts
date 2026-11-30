import { offlineEdits, subscribeOfflineEdits } from './offlineEdits'
import { type OfflineReplayOptions, replayOfflineEdits } from './offlineEditReplay'

/**
 * When the outbox is sent (TOL-422): at startup and whenever the browser reports the network
 * back, then again after a delay while something could not be sent, and soon after an edit
 * is kept while online (a note that still waits for its replay keeps queueing).
 */

export interface OfflineEditSyncOptions extends OfflineReplayOptions {
  window: Window
  retryMs?: number
  settleMs?: number
}

const RETRY_MS = 15_000
const SETTLE_MS = 1_000

export function startOfflineEditSync({ window: win, retryMs = RETRY_MS, settleMs = SETTLE_MS, ...replay }: OfflineEditSyncOptions): () => void {
  let running = false
  let again = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const schedule = (delay: number) => {
    clearTimeout(timer)
    timer = setTimeout(run, delay)
  }

  async function run(): Promise<void> {
    if (win.navigator.onLine === false) return
    if (running) {
      again = true
      return
    }
    running = true
    try {
      const { complete } = await replayOfflineEdits(replay)
      if (!complete) schedule(retryMs)
    } finally {
      running = false
    }
    if (again) {
      again = false
      void run()
    }
  }

  const onOnline = () => void run()
  const onKept = () => {
    if (offlineEdits().length > 0) schedule(settleMs)
  }
  win.addEventListener('online', onOnline)
  const unsubscribe = subscribeOfflineEdits(onKept)
  void run()
  return () => {
    clearTimeout(timer)
    win.removeEventListener('online', onOnline)
    unsubscribe()
  }
}
