import { type MutableRefObject, useCallback, useEffect, useEffectEvent, useRef } from 'react'

export type AutoGitTrigger = 'idle' | 'inactive'

interface UseAutoGitOptions {
  enabled: boolean
  idleThresholdSeconds: number
  inactiveThresholdSeconds: number
  isGitVault: boolean
  hasPendingChanges: boolean
  hasUnsavedChanges: boolean
  refreshPendingChanges: () => Promise<unknown>
  onCheckpoint: (trigger: AutoGitTrigger) => Promise<boolean>
}

const PENDING_CHANGE_REFRESH_MS = 5_000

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
}

interface CheckpointRun {
  onCheckpoint: UseAutoGitOptions['onCheckpoint']
  trigger: AutoGitTrigger
  triggerState: TriggerState
  lastActivityAt: number
}

function runCheckpoint({ onCheckpoint, trigger, triggerState, lastActivityAt }: CheckpointRun): void {
  void onCheckpoint(trigger)
    .then((didRun) => {
      if (didRun) markTriggerAsHandled(triggerState, trigger, lastActivityAt)
    })
    .catch((err) => {
      markTriggerAsHandled(triggerState, trigger, lastActivityAt)
      console.warn('[git] Auto-commit failed:', err)
    })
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

function useAutoGitRefs(): AutoGitRefs {
  const lastActivityAtRef = useRef(0)
  const lastTriggeredRef = useRef<TriggerState>({ idle: null, inactive: null })
  const appActiveRef = useRef(true)
  return { lastActivityAtRef, lastTriggeredRef, appActiveRef }
}

function usePendingChangesActivity(hasPendingChanges: boolean, recordActivity: () => void): void {
  const hadPendingChangesRef = useRef(hasPendingChanges)
  useEffect(() => {
    if (hasPendingChanges && !hadPendingChangesRef.current) {
      recordActivity()
    }
    hadPendingChangesRef.current = hasPendingChanges
  }, [hasPendingChanges, recordActivity])
}

function maybeRunCheckpoint(options: UseAutoGitOptions, refs: AutoGitRefs, trigger: AutoGitTrigger): void {
  const {
    enabled,
    idleThresholdSeconds,
    inactiveThresholdSeconds,
    isGitVault,
    hasPendingChanges,
    hasUnsavedChanges,
    onCheckpoint,
  } = options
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

  runCheckpoint({ onCheckpoint, trigger, triggerState, lastActivityAt })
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
  const { enabled, hasPendingChanges } = options
  const refreshPendingChanges = useEffectEvent(() => options.refreshPendingChanges())
  const refs = useAutoGitRefs()
  const { lastActivityAtRef, lastTriggeredRef, appActiveRef } = refs

  const recordActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now()
    resetTriggerState(lastTriggeredRef.current)
  }, [lastActivityAtRef, lastTriggeredRef])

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

  usePendingChangesActivity(hasPendingChanges, recordActivity)

  useEffect(() => {
    if (!enabled) return

    return subscribeAutoGitIntervals(
      () => refreshPendingChanges(),
      () => {
        maybeTriggerCheckpoint(activeTrigger(appActiveRef.current))
      },
    )
  }, [appActiveRef, enabled])

  return { recordActivity }
}
