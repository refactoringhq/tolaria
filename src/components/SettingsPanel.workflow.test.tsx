import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '../types'
import { SettingsPanel } from './SettingsPanel'
import { emptySettings, saveSettingsPanel, prepareSettingsEnvironment } from './SettingsPanel.testUtils'

const { trackEventMock } = vi.hoisted(() => ({ trackEventMock: vi.fn() }))

vi.mock('../lib/telemetry', () => ({
  trackEvent: trackEventMock,
  isAlphaBuild: () => false,
  isFeatureEnabled: () => false,
}))

const onSave = vi.fn()
const onClose = vi.fn()

function expectAutoGitControlsDisabled() {
  expect(screen.getByRole('switch', { name: 'Enable AutoGit' })).toBeDisabled()
  expect(screen.getByRole('switch', { name: 'Use AI for AutoGit commit messages' })).toBeDisabled()
  expect(screen.getByTestId('settings-autogit-idle-threshold')).toBeDisabled()
  expect(screen.getByTestId('settings-autogit-inactive-threshold')).toBeDisabled()
}

function renderOpenSettings(settings: Settings = emptySettings) {
  return render(<SettingsPanel open={true} settings={settings} onSave={onSave} onClose={onClose} />)
}

function expectSettingsSaved(partial: Partial<Settings>) {
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining(partial))
}

beforeEach(() => {
  vi.clearAllMocks()
  prepareSettingsEnvironment()
})

describe('SettingsPanel workflow, Git and privacy', () => {
  it.each([
    ['Organize notes explicitly', 'true'],
    ['Auto-advance to next Inbox item', 'false'],
    ['Auto-rename untitled notes from first H1', 'true'],
  ])('starts with “%s” set to %s', (name, checked) => {
    renderOpenSettings()
    expect(screen.getByRole('switch', { name })).toHaveAttribute('aria-checked', checked)
  })

  it.each<[string, Partial<Settings>]>([
    ['Enable Git features', { git_enabled: false }],
    ['Auto-rename untitled notes from first H1', { initial_h1_auto_rename_enabled: false }],
    ['Auto-advance to next Inbox item', { auto_advance_inbox_after_organize: true }],
  ])('saves “%s” once it is switched', (name, saved) => {
    renderOpenSettings()
    fireEvent.click(screen.getByRole('switch', { name }))
    saveSettingsPanel()
    expectSettingsSaved(saved)
  })

  it('defaults AutoGit to off with recommended thresholds', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    expect(screen.getAllByText('Git')).not.toHaveLength(0)
    expect(screen.getByRole('switch', { name: 'Enable Git features' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'Enable AutoGit' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByTestId('settings-autogit-idle-threshold')).toHaveValue(90)
    expect(screen.getByTestId('settings-autogit-inactive-threshold')).toHaveValue(30)
  })

  it('defaults the Git provider selector to native Git', () => {
    renderOpenSettings()

    expect(screen.getByTestId('settings-git-provider')).toHaveAttribute('data-value', 'native')
    expect(screen.queryByTestId('settings-git-wsl-distro')).not.toBeInTheDocument()
  })

  it('saves an explicit WSL Git provider and distribution', async () => {
    renderOpenSettings()

    fireEvent.pointerDown(screen.getByTestId('settings-git-provider'), { button: 0, pointerType: 'mouse' })
    fireEvent.click(screen.getByRole('option', { name: 'WSL2 Git' }))

    await waitFor(() => {
      expect(screen.getByTestId('settings-git-wsl-distro')).toHaveAttribute('data-value', 'Ubuntu')
    })

    saveSettingsPanel()

    expectSettingsSaved({
      git_provider: 'wsl',
      git_wsl_distro: 'Ubuntu',
    })
    expect(trackEventMock).toHaveBeenCalledWith('git_provider_changed', { provider: 'wsl' })
  })

  it('tests the selected WSL Git provider without leaving settings', async () => {
    renderOpenSettings()

    fireEvent.pointerDown(screen.getByTestId('settings-git-provider'), { button: 0, pointerType: 'mouse' })
    fireEvent.click(screen.getByRole('option', { name: 'WSL2 Git' }))
    await waitFor(() => {
      expect(screen.getByTestId('settings-git-wsl-distro')).toHaveAttribute('data-value', 'Ubuntu')
    })

    fireEvent.click(screen.getByTestId('settings-git-provider-test'))

    expect(await screen.findByText('Connection works. git version 2.43.0')).toBeInTheDocument()
    expect(trackEventMock).toHaveBeenCalledWith('git_provider_tested', {
      available: 1,
      provider: 'wsl',
    })
  })

  it('tracks explicit WSL distribution changes without leaking distro names', async () => {
    renderOpenSettings({
      ...emptySettings,
      git_provider: 'wsl',
      git_wsl_distro: 'Ubuntu',
    })

    fireEvent.pointerDown(screen.getByTestId('settings-git-wsl-distro'), { button: 0, pointerType: 'mouse' })
    fireEvent.click(screen.getByRole('option', { name: 'Default WSL distribution' }))

    expect(trackEventMock).toHaveBeenCalledWith('git_wsl_distro_changed', {
      has_distro: 0,
    })
  })

  it('keeps the Git provider selector keyboard accessible', () => {
    renderOpenSettings()

    const trigger = screen.getByTestId('settings-git-provider')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown', code: 'ArrowDown' })

    expect(screen.getByRole('option', { name: 'WSL2 Git' })).toBeInTheDocument()
  })

  it('disables AutoGit controls when Git features are disabled globally', () => {
    render(
      <SettingsPanel
        open={true}
        settings={{ ...emptySettings, git_enabled: false, autogit_enabled: true }}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(screen.getByRole('switch', { name: 'Enable Git features' })).toHaveAttribute('aria-checked', 'false')
    expectAutoGitControlsDisabled()
  })

  it('saves AutoGit preferences when toggled and edited', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.click(screen.getByRole('switch', { name: 'Enable AutoGit' }))
    fireEvent.change(screen.getByTestId('settings-autogit-idle-threshold'), { target: { value: '120' } })
    fireEvent.change(screen.getByTestId('settings-autogit-inactive-threshold'), { target: { value: '45' } })
    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      autogit_enabled: true,
      autogit_idle_threshold_seconds: 120,
      autogit_inactive_threshold_seconds: 45,
    }))
  })

  it('saves the AutoGit AI commit-message preference', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.click(screen.getByRole('switch', { name: 'Use AI for AutoGit commit messages' }))
    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      autogit_use_ai_commit_messages: true,
    }))
    expect(trackEventMock).toHaveBeenCalledWith('autogit_ai_commit_messages_changed', {
      enabled: 1,
    })
  })

  it('disables AutoGit controls when the current vault is not git-enabled', () => {
    render(
      <SettingsPanel
        open={true}
        settings={emptySettings}
        isGitVault={false}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expectAutoGitControlsDisabled()
  })

  it('shows the parent Git repository root', async () => {
    const handlers = window.__mockHandlers as Record<string, unknown>
    const originalHandler = handlers.git_workspace_info
    handlers.git_workspace_info = () => ({
      vaultRoot: '/repo/docs',
      gitRoot: '/repo',
      vaultPathspec: 'docs',
      gitRootRelation: 'parent',
      resolutionFailure: null,
    })

    render(
      <SettingsPanel
        open={true}
        settings={emptySettings}
        isGitVault={true}
        vaultPath="/repo/docs"
        onSave={onSave}
        onClose={onClose}
      />
    )

    const root = await screen.findByTestId('settings-git-root')
    expect(root).toHaveTextContent('/repo')
    expect(root).toBeVisible()
    expect(screen.getByText(/Repository-wide sync actions use this parent folder/)).toBeInTheDocument()

    handlers.git_workspace_info = originalHandler
  })

  it('saves the organization workflow preference when toggled off', () => {
    const onSaveExplicitOrganization = vi.fn()
    render(
      <SettingsPanel
        open={true}
        settings={emptySettings}
        onSave={onSave}
        explicitOrganizationEnabled={true}
        onSaveExplicitOrganization={onSaveExplicitOrganization}
        onClose={onClose}
      />
    )

    fireEvent.click(screen.getByRole('switch', { name: 'Organize notes explicitly' }))
    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSaveExplicitOrganization).toHaveBeenCalledWith(false)
  })

  describe('Privacy & Telemetry section', () => {
    it('renders crash reporting and analytics toggles', () => {
      render(
        <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
      )
      expect(screen.getByTestId('settings-crash-reporting')).toBeInTheDocument()
      expect(screen.getByTestId('settings-analytics')).toBeInTheDocument()
    })

    it('toggles reflect initial settings state', () => {
      const withTelemetry: Settings = {
        ...emptySettings,
        telemetry_consent: true,
        crash_reporting_enabled: true,
        analytics_enabled: false,
        anonymous_id: 'test-uuid',
      }
      render(
        <SettingsPanel open={true} settings={withTelemetry} onSave={onSave} onClose={onClose} />
      )

      const crashCheckbox = within(screen.getByTestId('settings-crash-reporting')).getByRole('checkbox')
      const analyticsCheckbox = within(screen.getByTestId('settings-analytics')).getByRole('checkbox')

      expect(crashCheckbox).toHaveAttribute('aria-checked', 'true')
      expect(analyticsCheckbox).toHaveAttribute('aria-checked', 'false')
    })

    it('saves telemetry settings when toggled and saved', () => {
      render(
        <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
      )

      fireEvent.click(within(screen.getByTestId('settings-crash-reporting')).getByRole('checkbox'))
      fireEvent.click(screen.getByTestId('settings-save'))

      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
        crash_reporting_enabled: true,
        analytics_enabled: false,
      }))
    })
  })
})
