import { useCallback, useEffect, useEffectEvent, useRef } from 'react'
import type { CheckpointOutcome, PushRetryTarget } from '../utils/autoGitWork'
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
  onCheckpoint: (trigger: AutoGitTrigger, retryPush?: PushRetryTarget[]) => Promise<CheckpointOutcome>
}

const PENDING_CHANGE_REFRESH_MS = 5_000
const FIRST_RETRY_MS = 30_000
const MAX_RETRY_MS = 5 * 60_000

interface PushRetry {
  targets: PushRetryTarget[]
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

function nextPushRetry(targets: PushRetryTarget[], previous: PushRetry | null): PushRetry {
  const delay = previous ? Math.min(previous.delay * 2, MAX_RETRY_MS) : FIRST_RETRY_MS
  return { targets, delay, dueAt: Date.now() + delay }
}

function startsNewActivity(
  previous: AutoGitWorkState | undefined,
  current: AutoGitWorkState,
  checkpointActive: boolean,
): boolean {
  if (previous?.scope !== current.scope) return true
  if (previous.activitySignature === current.activitySignature) return false
  if (!previous.activitySignature && !checkpointActive) return true
  // A checkpoint clears files one repository at a time, and updated ahead counts
  // can arrive after it resolves. Neither should rearm an entire batch.
  return [...current.files].some(file => !previous.files.has(file))
}

function shouldTriggerCheckpoint({
  eligibility,
  inFlight,
  retry,
  trigger,
  lastTriggeredAt,
  lastActivityAt,
  idleThresholdSeconds,
  inactiveThresholdSeconds,
}: {
  eligibility: CheckpointEligibility
  inFlight: boolean
  retry: PushRetry | null
  trigger: AutoGitTrigger
  lastTriggeredAt: number | null
  lastActivityAt: number
  idleThresholdSeconds: number
  inactiveThresholdSeconds: number
}): boolean {
  if (inFlight || !isCheckpointEligible(eligibility)) return false
  if (retry && Date.now() < retry.dueAt) return false
  if (lastTriggeredAt === lastActivityAt) return false

  const thresholdMs = thresholdMsForTrigger(trigger, idleThresholdSeconds, inactiveThresholdSeconds)
  return Date.now() - lastActivityAt >= thresholdMs
}

export function useAutoGit({
  enabled,
  idleThresholdSeconds,
  inactiveThresholdSeconds,
  isGitVault,
  hasPendingChanges,
  pendingWork,
  hasUnsavedChanges,
  refreshPendingChanges,
  onCheckpoint,
}: UseAutoGitOptions): AutoGitState {
  const lastActivityAtRef = useRef(0)
  const inFlightRef = useRef(false)
  const previousWorkRef = useRef<AutoGitWorkState | undefined>(undefined)
  const lastTriggeredRef = useRef<TriggerState>({ idle: null, inactive: null })
  const appActiveRef = useRef(true)
  const retryRef = useRef<PushRetry | null>(null)

  const recordActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now()
    retryRef.current = null
    resetTriggerState(lastTriggeredRef.current)
  }, [])

  const maybeTriggerCheckpoint = useEffectEvent(async (trigger: AutoGitTrigger) => {
    const lastActivityAt = lastActivityAtRef.current
    const retry = retryRef.current
    const eligibility = { enabled, isGitVault, hasPendingChanges, hasUnsavedChanges }
    if (
      !shouldTriggerCheckpoint({
        eligibility,
        inFlight: inFlightRef.current,
        retry,
        trigger,
        lastTriggeredAt: Reflect.get(lastTriggeredRef.current, trigger) as number | null,
        lastActivityAt,
        idleThresholdSeconds,
        inactiveThresholdSeconds,
      })
    )
      return

    inFlightRef.current = true
    let outcome: CheckpointOutcome
    try {
      outcome = await (retry ? onCheckpoint(trigger, retry.targets) : onCheckpoint(trigger))
    } catch (err) {
      console.warn('[git] Auto-commit failed:', err)
      outcome = true
    } finally {
      inFlightRef.current = false
    }

    if (!outcome || lastActivityAt !== lastActivityAtRef.current) return
    if (outcome !== true) {
      retryRef.current = nextPushRetry(outcome.retryPush, retry)
      return
    }
    retryRef.current = null
    markTriggerAsHandled(lastTriggeredRef.current, trigger, lastActivityAt)
  })

  const updateAppActivity = useEffectEvent((active: boolean) => {
    if (appActiveRef.current === active) return
    appActiveRef.current = active

    if (active) {
      lastTriggeredRef.current.inactive = null
    } else {
      lastTriggeredRef.current.idle = null
    }

    void maybeTriggerCheckpoint(active ? 'idle' : 'inactive')
  })

  useEffect(() => {
    lastActivityAtRef.current = Date.now()
    appActiveRef.current = isDocumentActive()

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
  }, [])

  useEffect(() => {
    const previous = previousWorkRef.current
    previousWorkRef.current = pendingWork
    const checkpointActive = inFlightRef.current || retryRef.current !== null
    const changed = pendingWork ? startsNewActivity(previous, pendingWork, checkpointActive) : hasPendingChanges
    if (changed) recordActivity()
  }, [hasPendingChanges, pendingWork, recordActivity])

  useEffect(() => {
    if (!enabled) return

    const refreshId = window.setInterval(() => {
      void refreshPendingChanges()
    }, PENDING_CHANGE_REFRESH_MS)
    const id = window.setInterval(() => {
      void maybeTriggerCheckpoint(appActiveRef.current ? 'idle' : 'inactive')
    }, 1000)

    return () => {
      window.clearInterval(refreshId)
      window.clearInterval(id)
    }
  }, [enabled, refreshPendingChanges])

  return { recordActivity }
}
