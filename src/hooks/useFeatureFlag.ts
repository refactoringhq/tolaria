/**
 * Feature flag hook backed by PostHog + release channels.
 *
 * Flags are resolved in order:
 *   1. localStorage override (`ff_<name>`) — for dev/QA testing
 *   2. PostHog feature flags (evaluated by release channel)
 *   3. Alpha channel always returns true (sees all features). Flags in `DISABLED_FEATURE_FLAGS` (`graph_layout` and `obsidian_bases`) ignore the channel: they are on in Alpha builds and off in Stable builds
 */

import { useSyncExternalStore } from 'react'
import type { TranslationKey } from '../lib/i18n'
import { isFeatureEnabled } from '../lib/telemetry'

export type FeatureFlagName = 'example_flag' | 'graph_layout' | 'obsidian_bases'

export const FEATURE_FLAGS: Array<{ name: FeatureFlagName; descriptionKey: TranslationKey }> = [
  { name: 'example_flag', descriptionKey: 'settings.featureFlags.example_flag.description' },
  { name: 'graph_layout', descriptionKey: 'settings.featureFlags.graph_layout.description' },
  { name: 'obsidian_bases', descriptionKey: 'settings.featureFlags.obsidian_bases.description' },
]

const FEATURE_FLAGS_CHANGED = 'tolaria:feature-flags-changed'

function notifyFeatureFlagsChanged(): void {
  window.dispatchEvent(new Event(FEATURE_FLAGS_CHANGED))
}

export function setFeatureFlagOverride(flag: FeatureFlagName, enabled: boolean): void {
  try { localStorage.setItem(`ff_${flag}`, String(enabled)) } catch { /* Storage may be unavailable. */ }
  notifyFeatureFlagsChanged()
}

export function resetFeatureFlag(flag: FeatureFlagName): void {
  try { localStorage.removeItem(`ff_${flag}`) } catch { /* Storage may be unavailable. */ }
  notifyFeatureFlagsChanged()
}

function storedOverride(flag: FeatureFlagName): boolean | null {
  try {
    const override = localStorage.getItem(`ff_${flag}`)
    return override === null ? null : override === 'true'
  } catch {
    // localStorage may be unavailable in some contexts
    return null
  }
}

/** Reads a flag outside React (registries, command builders); the hook below is the React entry point. */
export function readFeatureFlag(flag: FeatureFlagName): boolean {
  const override = storedOverride(flag)
  if (override !== null) return override
  try {
    return isFeatureEnabled(flag)
  } catch {
    // Telemetry not initialised (tests, early boot): unreleased features stay off.
    return false
  }
}

export function useFeatureFlag(flag: FeatureFlagName): boolean {
  useSyncExternalStore(
    (listener) => {
      window.addEventListener(FEATURE_FLAGS_CHANGED, listener)
      return () => window.removeEventListener(FEATURE_FLAGS_CHANGED, listener)
    },
    () => `${readFeatureFlag(flag)}:${storedOverride(flag)}`,
    () => `${readFeatureFlag(flag)}:${storedOverride(flag)}`,
  )
  return readFeatureFlag(flag)
}
