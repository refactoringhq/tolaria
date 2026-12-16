import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '../types'
import { SettingsPanel } from './SettingsPanel'

const { isAlphaBuildMock, isFeatureEnabledMock } = vi.hoisted(() => ({
  isAlphaBuildMock: vi.fn(() => false),
  isFeatureEnabledMock: vi.fn((flag: string) => flag !== 'example_flag'),
}))

vi.mock('../lib/telemetry', () => ({
  trackEvent: vi.fn(),
  isAlphaBuild: isAlphaBuildMock,
  isFeatureEnabled: isFeatureEnabledMock,
}))

vi.mock('../utils/macosDismissableEscapeSurface', () => ({
  registerMacosDismissableEscapeSurface: vi.fn(() => vi.fn()),
}))

const settings: Settings = {
  auto_pull_interval_minutes: null,
  telemetry_consent: null,
  crash_reporting_enabled: null,
  analytics_enabled: null,
  anonymous_id: null,
  release_channel: null,
}

describe('Alpha feature flags in Settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isAlphaBuildMock.mockReturnValue(false)
    window.localStorage.clear()
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addListener: vi.fn(), removeListener: vi.fn() })
    HTMLElement.prototype.hasPointerCapture ??= () => false
    HTMLElement.prototype.setPointerCapture ??= () => {}
    HTMLElement.prototype.releasePointerCapture ??= () => {}
  })

  it('lists known flags, changes their stored state, and resets to defaults in Alpha', () => {
    isAlphaBuildMock.mockReturnValue(true)
    const onFeatureFlagsChanged = vi.fn()
    const view = render(
      <SettingsPanel open settings={settings} onSave={vi.fn()} onClose={vi.fn()} onFeatureFlagsChanged={onFeatureFlagsChanged} />,
    )

    expect(screen.getAllByText('Feature flags')).toHaveLength(2)
    for (const name of ['example_flag', 'graph_layout', 'obsidian_bases']) {
      expect(screen.getByText(name)).toBeInTheDocument()
      expect(screen.getByRole('switch', { name: `Toggle ${name}` })).toBeInTheDocument()
    }

    const graphSwitch = screen.getByRole('switch', { name: 'Toggle graph_layout' })
    expect(graphSwitch).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(graphSwitch)
    expect(window.localStorage.getItem('ff_graph_layout')).toBe('false')
    expect(graphSwitch).toHaveAttribute('aria-checked', 'false')
    expect(onFeatureFlagsChanged).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: 'Reset graph_layout to its default' }))
    expect(window.localStorage.getItem('ff_graph_layout')).toBeNull()
    expect(graphSwitch).toHaveAttribute('aria-checked', 'true')
    expect(onFeatureFlagsChanged).toHaveBeenCalledTimes(2)
    view.unmount()
  })

  it('does not render the section in Stable', () => {
    isAlphaBuildMock.mockReturnValue(false)
    render(<SettingsPanel open settings={settings} onSave={vi.fn()} onClose={vi.fn()} />)
    expect(screen.queryByText('Feature flags')).not.toBeInTheDocument()
  })
})
