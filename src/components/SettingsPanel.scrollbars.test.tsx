import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Settings } from '../types'
import { SettingsPanel } from './SettingsPanel'

const { trackEventMock } = vi.hoisted(() => ({ trackEventMock: vi.fn() }))

vi.mock('../lib/telemetry', () => ({
  trackEvent: trackEventMock,
  isAlphaBuild: () => false,
  isFeatureEnabled: () => false,
}))

const emptySettings: Settings = {
  auto_pull_interval_minutes: null,
  telemetry_consent: null,
  crash_reporting_enabled: null,
  analytics_enabled: null,
  anonymous_id: null,
  release_channel: null,
}

function renderSettings(settings: Settings, onSave = vi.fn()) {
  render(<SettingsPanel open={true} settings={settings} onSave={onSave} onClose={vi.fn()} />)
  return onSave
}

function scrollbarSwitch() {
  return within(screen.getByTestId('settings-always-show-scrollbars')).getByRole('switch', { name: 'Always show scrollbars' })
}

describe('SettingsPanel Always show scrollbars', () => {
  beforeEach(() => {
    trackEventMock.mockClear()
  })

  it('is off by default and lives in Appearance', () => {
    renderSettings(emptySettings)

    expect(document.getElementById('settings-section-appearance')).toContainElement(scrollbarSwitch())
    expect(scrollbarSwitch()).toHaveAttribute('aria-checked', 'false')
  })

  it('saves and tracks turning it on', () => {
    const onSave = renderSettings(emptySettings)

    fireEvent.click(scrollbarSwitch())
    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ always_show_scrollbars: true }))
    expect(trackEventMock).toHaveBeenCalledWith('always_show_scrollbars_changed', { enabled: 1 })
  })

  it('shows a saved preference and saves turning it off', () => {
    const onSave = renderSettings({ ...emptySettings, always_show_scrollbars: true })

    expect(scrollbarSwitch()).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(scrollbarSwitch())
    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ always_show_scrollbars: false }))
    expect(trackEventMock).toHaveBeenCalledWith('always_show_scrollbars_changed', { enabled: 0 })
  })
})
