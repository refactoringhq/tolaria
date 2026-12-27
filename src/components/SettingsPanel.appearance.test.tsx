import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { THEME_MODE_STORAGE_KEY } from '../lib/themeMode'
import type { Settings } from '../types'
import { SettingsPanel } from './SettingsPanel'
import { emptySettings, installMatchMedia, saveSettingsPanel, prepareSettingsEnvironment } from './SettingsPanel.testUtils'

const { trackEventMock } = vi.hoisted(() => ({ trackEventMock: vi.fn() }))

vi.mock('../lib/telemetry', () => ({
  trackEvent: trackEventMock,
  isAlphaBuild: () => false,
  isFeatureEnabled: () => false,
}))

const onSave = vi.fn()
const onClose = vi.fn()

function renderOpenSettings(settings: Settings = emptySettings) {
  return render(<SettingsPanel open={true} settings={settings} onSave={onSave} onClose={onClose} />)
}

function expectSettingsSaved(partial: Partial<Settings>) {
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining(partial))
}

function selectThemeMode(label: string) {
  fireEvent.click(screen.getByRole('radio', { name: label }))
}

beforeEach(() => {
  vi.clearAllMocks()
  prepareSettingsEnvironment()
})

describe('SettingsPanel appearance, language, updates and default agent', () => {
  it('defaults the color mode control to light', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    expect(screen.getByTestId('settings-theme-mode')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('aria-checked', 'false')
  })

  it('defaults the language selector to system language', () => {
    render(
      <SettingsPanel
        open={true}
        settings={emptySettings}
        locale="en"
        systemLocale="zh-CN"
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(screen.getByTestId('settings-ui-language')).toHaveAttribute('data-value', 'system')
    expect(screen.getByText('系统（简体中文）')).toBeInTheDocument()
  })

  it('defaults date display to friendly in Appearance, note width to normal, and sidebar type pluralization to enabled', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    expect(screen.getByTestId('settings-date-display-format')).toHaveAttribute('data-value', 'friendly')
    expect(document.getElementById('settings-section-appearance')).toContainElement(screen.getByTestId('settings-date-display-format'))
    expect(screen.getByTestId('settings-default-note-width')).toHaveAttribute('data-value', 'normal')
    expect(
      within(screen.getByTestId('settings-sidebar-type-pluralization')).getByRole('switch')
    ).toHaveAttribute('aria-checked', 'true')
  })

  it('preserves saved date display, default note width, and sidebar type pluralization preferences', () => {
    render(
      <SettingsPanel
        open={true}
        settings={{
          ...emptySettings,
          date_display_format: 'iso',
          note_width_mode: 'wide',
          sidebar_type_pluralization_enabled: false,
        }}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(screen.getByTestId('settings-date-display-format')).toHaveAttribute('data-value', 'iso')
    expect(screen.getByTestId('settings-default-note-width')).toHaveAttribute('data-value', 'wide')
    expect(
      within(screen.getByTestId('settings-sidebar-type-pluralization')).getByRole('switch')
    ).toHaveAttribute('aria-checked', 'false')
  })

  it('saves date display, default note width, and sidebar type pluralization preferences', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.pointerDown(screen.getByTestId('settings-date-display-format'), { button: 0, pointerType: 'mouse' })
    fireEvent.click(screen.getByRole('option', { name: 'ISO (2026-05-11)' }))
    fireEvent.pointerDown(screen.getByTestId('settings-default-note-width'), { button: 0, pointerType: 'mouse' })
    fireEvent.click(screen.getByRole('option', { name: 'Wide' }))
    fireEvent.click(within(screen.getByTestId('settings-sidebar-type-pluralization')).getByRole('switch'))
    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      date_display_format: 'iso',
      note_width_mode: 'wide',
      sidebar_type_pluralization_enabled: false,
    }))
    expect(trackEventMock).toHaveBeenCalledWith('date_display_format_changed', { format: 'iso' })
  })

  it('keeps the language selector keyboard accessible', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    const trigger = screen.getByTestId('settings-ui-language')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown', code: 'ArrowDown' })

    expect(screen.getByRole('option', { name: 'Simplified Chinese' })).toBeInTheDocument()
  })

  it('saves the selected UI language and updates visible settings text', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.pointerDown(screen.getByTestId('settings-ui-language'), { button: 0, pointerType: 'mouse' })
    fireEvent.click(screen.getByRole('option', { name: 'Simplified Chinese' }))

    expect(screen.getByText('设置')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      ui_language: 'zh-CN',
    }))
  })

  it('uses the stored color mode mirror when settings have no saved mode', () => {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'dark')

    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
  })

  it('saves the selected dark color mode', () => {
    renderOpenSettings()

    selectThemeMode('Dark')
    saveSettingsPanel()

    expectSettingsSaved({
      theme_mode: 'dark',
    })
  })

  it('applies the selected dark color mode immediately while settings stays open', () => {
    renderOpenSettings()

    selectThemeMode('Dark')

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(document.documentElement).toHaveClass('dark')
    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark')
    expectSettingsSaved({
      theme_mode: 'dark',
    })
  })

  it('saves system color mode while applying the current OS appearance immediately', () => {
    installMatchMedia(true)
    renderOpenSettings()

    selectThemeMode('System')
    saveSettingsPanel()

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(document.documentElement).toHaveClass('dark')
    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('system')
    expectSettingsSaved({
      theme_mode: 'system',
    })
  })

  it('preserves a saved dark color mode until changed', () => {
    render(
      <SettingsPanel
        open={true}
        settings={{ ...emptySettings, theme_mode: 'dark' }}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      theme_mode: 'dark',
    }))
  })

  it('defaults the release channel trigger to stable', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    expect(screen.getByTestId('settings-release-channel')).toHaveAttribute('data-value', 'stable')
    expect(screen.queryByText(/Beta\/Stable/i)).not.toBeInTheDocument()
  })

  it('defaults automatic update checks to on', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    expect(screen.getByRole('switch', { name: 'Check for updates automatically' })).toHaveAttribute('aria-checked', 'true')
  })

  it('saves and tracks the automatic update checks preference when toggled off', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.click(screen.getByRole('switch', { name: 'Check for updates automatically' }))
    fireEvent.click(screen.getByTestId('settings-save'))

    expectSettingsSaved({
      automatic_update_checks_enabled: false,
    })
    expect(trackEventMock).toHaveBeenCalledWith('automatic_update_checks_changed', {
      enabled: 0,
    })
  })

  it('anchors the default agent dropdown with the popper strategy', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.pointerDown(screen.getByTestId('settings-default-ai-agent'), { button: 0, pointerType: 'mouse' })

    expect(document.querySelector('[data-anchor-strategy="popper"]')).toBeInTheDocument()
  })

  it('keeps keyboard opening enabled for the default agent dropdown', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    const trigger = screen.getByTestId('settings-default-ai-agent')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown', code: 'ArrowDown' })

    expect(document.querySelector('[data-anchor-strategy="popper"]')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Codex/i })).toBeInTheDocument()
  })

  it('treats a legacy beta release channel as stable', () => {
    render(
      <SettingsPanel
        open={true}
        settings={{ ...emptySettings, release_channel: 'beta' }}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(screen.getByTestId('settings-release-channel')).toHaveAttribute('data-value', 'stable')
    expect(screen.queryByText('Beta')).not.toBeInTheDocument()
  })

  it('preserves alpha when alpha is already selected', () => {
    const alphaSettings: Settings = {
      ...emptySettings,
      release_channel: 'alpha',
    }

    render(
      <SettingsPanel open={true} settings={alphaSettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      release_channel: 'alpha',
    }))
  })
})
