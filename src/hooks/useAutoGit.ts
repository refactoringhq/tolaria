import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, type MutableRefObject } from 'react'
import type { CheckpointOutcome, PushRetryRequest, PushRetryTarget } from '../utils/autoGitWork'
import type { AutoGitWorkState } from './useAutoGitWork'

export type AutoGitTrigger = 'idle' | 'inactive'

interface UseAutoGitOptions {
  enabled: boolean
  idleThresholdSeconds: number
  inactiveThresholdSeconds: number
  isGitVault: boolean
  hasPendingChanges: boolean
  pendingWork?: AutoGitWorkState
  hasUnsavedChanges: boolean
  refreshPendingChanges: () => Promise<unknown>
  onCheckpoint: (trigger: AutoGitTrigger, retryPush?: PushRetryRequest) => Promise<CheckpointOutcome>
}

const PENDING_CHANGE_REFRESH_MS = 5_000
const FIRST_RETRY_MS = 30_000
const MAX_RETRY_MS = 5 * 60_000

interface PushRetry {
  targets: PushRetryTarget[]
  deferred: Map<string, PushRetryTarget>
  delay: number
  dueAt: number
}

interface TriggerState {
  idle: number | null
  inactive: number | null
}

interface AutoGitState {
  recordActivity: () => void
}

interface CheckpointEligibility {
  enabled: boolean
  isGitVault: boolean
  hasPendingChanges: boolean
  hasUnsavedChanges: boolean
}

function isDocumentActive(): boolean {
  return document.visibilityState === 'visible' && document.hasFocus()
}

function resetTriggerState(target: TriggerState): void {
  target.idle = null
  target.inactive = null
}

function thresholdMsForTrigger(
  trigger: AutoGitTrigger,
  idleThresholdSeconds: number,
  inactiveThresholdSeconds: number,
): number {
  return (trigger === 'idle' ? idleThresholdSeconds : inactiveThresholdSeconds) * 1000
}

function isCheckpointEligible({
  enabled,
  isGitVault,
  hasPendingChanges,
  hasUnsavedChanges,
}: CheckpointEligibility): boolean {
  return enabled && isGitVault && hasPendingChanges && !hasUnsavedChanges
}

function markTriggerAsHandled(target: TriggerState, trigger: AutoGitTrigger, activityAt: number): void {
  Reflect.set(target, trigger, activityAt)
}

function nextPushRetry(outcome: Exclude<CheckpointOutcome, false>, previous: PushRetry | null): PushRetry | null {
  if (outcome === true) return deferredPush(previous)
  const targets = outcome.retryPush
  const delay = previous?.delay ? Math.min(previous.delay * 2, MAX_RETRY_MS) : FIRST_RETRY_MS
  return { targets, delay, dueAt: Date.now() + delay, deferred: previous?.deferred ?? new Map() }
}

// A different vault can gain outgoing commits while a failed push backs off.
// Keep its branch identity and give it a separate push-only pass after recovery.
function deferOutgoing(retry: PushRetry, previous: AutoGitWorkState, current: AutoGitWorkState): void {
  for (const [vaultPath, status] of current.outgoing) {
    if (retry.targets.some(target => target.vaultPath === vaultPath)) continue
    if (status.ahead <= (previous.outgoing.get(vaultPath)?.ahead ?? 0)) continue
    retry.deferred.set(vaultPath, { vaultPath, branch: status.branch, upstream: status.upstream })
  }
}

function deferredPush(retry: PushRetry | null): PushRetry | null {
  if (!retry?.deferred.size) return null
  return { targets: [...retry.deferred.values()], dueAt: Date.now(), delay: 0, deferred: new Map() }
}

function startsNewActivity(
  previous: AutoGitWorkState | undefined,
  current: AutoGitWorkState,
  checkpointActive: boolean,
): boolean {
  if (previous?.scope !== current.scope) return true
  if (previous.activitySignature === current.activitySignature) return false
  if (!checkpointActive && [...current.outgoing].some(([path, status]) => status.ahead > (previous.outgoing.get(path)?.ahead ?? 0))) {
    return true
  }
  // A checkpoint clears files one repository at a time, and updated ahead counts
  // can arrive after it resolves. Neither should rearm an entire batch.
  return [...current.files].some(file => !previous.files.has(file))
}

interface AutoGitThresholds {
  idleThresholdSeconds: number
  inactiveThresholdSeconds: number
}

interface CheckpointTriggerCheck extends AutoGitThresholds {
  eligibility: CheckpointEligibility
  trigger: AutoGitTrigger
  lastTriggeredAt: number | null
  lastActivityAt: number
}

function shouldTriggerCheckpoint({
  eligibility,
  trigger,
  lastTriggeredAt,
  lastActivityAt,
  idleThresholdSeconds,
  inactiveThresholdSeconds,
}: CheckpointTriggerCheck): boolean {
  if (!isCheckpointEligible(eligibility)) return false
  if (lastTriggeredAt === lastActivityAt) return false

  const thresholdMs = thresholdMsForTrigger(trigger, idleThresholdSeconds, inactiveThresholdSeconds)
  return Date.now() - lastActivityAt >= thresholdMs
}

interface AutoGitRefs {
  lastActivityAtRef: MutableRefObject<number>
  lastTriggeredRef: MutableRefObject<TriggerState>
  appActiveRef: MutableRefObject<boolean>
  inFlightRef: MutableRefObject<boolean>
  retryAllowedRef: MutableRefObject<boolean>
  retryRef: MutableRefObject<PushRetry | null>
}

async function runCheckpoint(
  onCheckpoint: UseAutoGitOptions['onCheckpoint'],
  refs: AutoGitRefs,
  trigger: AutoGitTrigger,
): Promise<void> {
  const { inFlightRef, lastActivityAtRef, lastTriggeredRef, retryRef } = refs
  const lastActivityAt = lastActivityAtRef.current
  const retry = retryRef.current
  inFlightRef.current = true
  let outcome: CheckpointOutcome
  try {
    outcome = await (retry
      ? onCheckpoint(trigger, {
          targets: retry.targets,
          isCurrent: () => retryRef.current === retry && refs.retryAllowedRef.current,
        })
      : onCheckpoint(trigger))
  } catch (err) {
    console.warn('[git] Auto-commit failed:', err)
    outcome = true
  } finally {
    inFlightRef.current = false
  }

  if (!outcome || lastActivityAt !== lastActivityAtRef.current) return
  if (retry && !refs.retryAllowedRef.current) return
  retryRef.current = nextPushRetry(outcome, retry)
  if (retryRef.current) return
  markTriggerAsHandled(lastTriggeredRef.current, trigger, lastActivityAt)
}

function activeTrigger(active: boolean): AutoGitTrigger {
  return active ? 'idle' : 'inactive'
}

function resetOppositeTrigger(target: TriggerState, active: boolean): void {
  if (active) {
    target.inactive = null
  } else {
    target.idle = null
  }
}

function subscribeAppActivity(updateAppActivity: (active: boolean) => void): () => void {
  const handleFocus = () => {
    updateAppActivity(true)
  }
  const handleBlur = () => {
    updateAppActivity(false)
  }
  const handleVisibilityChange = () => {
    updateAppActivity(isDocumentActive())
  }

  window.addEventListener('focus', handleFocus)
  window.addEventListener('blur', handleBlur)
  document.addEventListener('visibilitychange', handleVisibilityChange)

  return () => {
    window.removeEventListener('focus', handleFocus)
    window.removeEventListener('blur', handleBlur)
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  }
}

function useAutoGitRefs(eligible: boolean): AutoGitRefs {
  const lastActivityAtRef = useRef(0)
  const lastTriggeredRef = useRef<TriggerState>({ idle: null, inactive: null })
  const appActiveRef = useRef(true)
  const inFlightRef = useRef(false)
  const retryRef = useRef<PushRetry | null>(null)
  const retryAllowedRef = useRef(false)
  useLayoutEffect(() => {
    retryAllowedRef.current = eligible
    return () => { retryAllowedRef.current = false }
  }, [eligible])
  return { lastActivityAtRef, lastTriggeredRef, appActiveRef, inFlightRef, retryRef, retryAllowedRef }
}

function usePendingChangesActivity(
  { hasPendingChanges, pendingWork }: UseAutoGitOptions,
  { inFlightRef, retryRef }: AutoGitRefs,
  recordActivity: () => void,
): void {
  const previousWorkRef = useRef<AutoGitWorkState | undefined>(undefined)
  useLayoutEffect(() => {
    const previous = previousWorkRef.current
    previousWorkRef.current = pendingWork
    const retry = retryRef.current
    if (retry && previous && pendingWork) deferOutgoing(retry, previous, pendingWork)
    const checkpointActive = inFlightRef.current || retry !== null
    const changed = pendingWork ? startsNewActivity(previous, pendingWork, checkpointActive) : hasPendingChanges
    if (changed) recordActivity()
  }, [hasPendingChanges, pendingWork, inFlightRef, retryRef, recordActivity])
}

function maybeRunCheckpoint(options: UseAutoGitOptions, refs: AutoGitRefs, trigger: AutoGitTrigger): void {
  const { enabled, idleThresholdSeconds, inactiveThresholdSeconds, isGitVault, hasPendingChanges, hasUnsavedChanges, onCheckpoint } = options
  if (refs.inFlightRef.current) return
  const retry = refs.retryRef.current
  if (retry && Date.now() < retry.dueAt) return
  const lastActivityAt = refs.lastActivityAtRef.current
  const triggerState = refs.lastTriggeredRef.current
  const shouldRun = shouldTriggerCheckpoint({
    eligibility: { enabled, isGitVault, hasPendingChanges, hasUnsavedChanges },
    trigger,
    lastTriggeredAt: Reflect.get(triggerState, trigger) as number | null,
    lastActivityAt,
    idleThresholdSeconds,
    inactiveThresholdSeconds,
  })
  if (!shouldRun) return

  void runCheckpoint(onCheckpoint, refs, trigger)
}

function subscribeAutoGitIntervals(
  refreshPendingChanges: UseAutoGitOptions['refreshPendingChanges'],
  tick: () => void,
): () => void {
  const refreshId = window.setInterval(() => {
    void refreshPendingChanges()
  }, PENDING_CHANGE_REFRESH_MS)
  const id = window.setInterval(tick, 1000)

  return () => {
    window.clearInterval(refreshId)
    window.clearInterval(id)
  }
}

export function useAutoGit(options: UseAutoGitOptions): AutoGitState {
  const { enabled, refreshPendingChanges } = options
  const refs = useAutoGitRefs(isCheckpointEligible(options))
  const { lastActivityAtRef, lastTriggeredRef, appActiveRef, retryRef } = refs

  const recordActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now()
    retryRef.current = null
    resetTriggerState(lastTriggeredRef.current)
  }, [lastActivityAtRef, lastTriggeredRef, retryRef])

  const maybeTriggerCheckpoint = useEffectEvent((trigger: AutoGitTrigger) => {
    maybeRunCheckpoint(options, refs, trigger)
  })

  const updateAppActivity = useEffectEvent((active: boolean) => {
    if (appActiveRef.current === active) return
    appActiveRef.current = active
    resetOppositeTrigger(lastTriggeredRef.current, active)
    maybeTriggerCheckpoint(activeTrigger(active))
  })

  useEffect(() => {
    lastActivityAtRef.current = Date.now()
    appActiveRef.current = isDocumentActive()
    return subscribeAppActivity((active) => updateAppActivity(active))
  }, [appActiveRef, lastActivityAtRef])

  usePendingChangesActivity(options, refs, recordActivity)

  useEffect(() => {
    if (!enabled) return

    return subscribeAutoGitIntervals(refreshPendingChanges, () => {
      maybeTriggerCheckpoint(activeTrigger(appActiveRef.current))
    })
  }, [appActiveRef, enabled, refreshPendingChanges])

  return { recordActivity }
}
