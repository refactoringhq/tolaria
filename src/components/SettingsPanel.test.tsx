import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiAgentsStatus } from '../lib/aiAgents'
import type { Settings } from '../types'
import { SettingsPanel } from './SettingsPanel'
import { emptySettings, saveSettingsPanel, prepareSettingsEnvironment } from './SettingsPanel.testUtils'
import type { VaultOption } from './status-bar/types'

const { trackEventMock, registerEscapeSurfaceMock, unregisterEscapeSurfaceMock } = vi.hoisted(() => ({
  trackEventMock: vi.fn(),
  registerEscapeSurfaceMock: vi.fn(),
  unregisterEscapeSurfaceMock: vi.fn(),
}))

vi.mock('../lib/telemetry', () => ({
  trackEvent: trackEventMock,
  isAlphaBuild: () => false,
  isFeatureEnabled: () => false,
}))

vi.mock('../utils/macosDismissableEscapeSurface', () => ({
  registerMacosDismissableEscapeSurface: registerEscapeSurfaceMock,
}))

const onSave = vi.fn()
const onClose = vi.fn()

const workspaceVaults: VaultOption[] = [
  { label: 'Personal Notes', path: '/personal', alias: 'personal', color: 'purple', available: true, mounted: true },
  { label: 'Team Vault', path: '/team', alias: 'team', available: true, mounted: false },
]

function editWorkspaceNameAndLabel(onUpdateWorkspaceIdentity: ReturnType<typeof vi.fn>) {
  const nameInput = screen.getByLabelText('Vault name for Personal Notes')
  fireEvent.change(nameInput, { target: { value: 'Personal Main' } })
  expect(nameInput).toHaveValue('Personal Main')
  expect(onUpdateWorkspaceIdentity).not.toHaveBeenCalled()
  fireEvent.blur(nameInput)
  expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith('/personal', { label: 'Personal Main' })

  onUpdateWorkspaceIdentity.mockClear()
  const labelInput = screen.getByLabelText('Vault label for Personal Notes')
  fireEvent.change(labelInput, { target: { value: 'pm' } })
  expect(labelInput).toHaveValue('PM')
  expect(onUpdateWorkspaceIdentity).not.toHaveBeenCalled()
  fireEvent.blur(labelInput)
  expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith('/personal', { shortLabel: 'PM' })
}

function editWorkspaceSlug(onUpdateWorkspaceIdentity: ReturnType<typeof vi.fn>) {
  const slugInput = screen.getByLabelText('Vault slug for Personal Notes')
  fireEvent.change(slugInput, { target: { value: ' Laputa / Main ' } })
  expect(onUpdateWorkspaceIdentity).not.toHaveBeenCalledWith('/personal', { alias: 'laputa-main' })
  fireEvent.blur(slugInput)
  expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith('/personal', { alias: 'laputa-main' })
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

describe('SettingsPanel visibility', () => {
  it('registers only while the Settings surface is visible', () => {
    registerEscapeSurfaceMock.mockReturnValue(unregisterEscapeSurfaceMock)
    const view = render(<SettingsPanel open settings={emptySettings} onSave={onSave} onClose={onClose} />)
    expect(registerEscapeSurfaceMock).toHaveBeenCalledOnce()
    view.rerender(<SettingsPanel open={false} settings={emptySettings} onSave={onSave} onClose={onClose} />)
    expect(unregisterEscapeSurfaceMock).toHaveBeenCalledOnce()
  })

  it('renders nothing when not open', () => {
    const { container } = render(<SettingsPanel open={false} settings={emptySettings} onSave={onSave} onClose={onClose} />)
    expect(container.innerHTML).toBe('')
  })

  it('renders modal when open', () => {
    render(<SettingsPanel open settings={emptySettings} onSave={onSave} onClose={onClose} />)
    expect(screen.getByText('Settings')).toBeInTheDocument()
    expect(screen.getAllByText('Sync & Updates').length).toBeGreaterThan(0)
  })
})

describe('SettingsPanel', () => {
  describe('settings and vault preferences', () => {

  it('separates local agents, local models, and API models in AI settings', async () => {
    const aiAgentsStatus: AiAgentsStatus = {
      claude_code: { status: 'installed', version: '2.1.18' },
      codex: { status: 'missing', version: null },
      copilot: { status: 'missing', version: null },
      opencode: { status: 'missing', version: null },
      pi: { status: 'missing', version: null },
      antigravity: { status: 'missing', version: null },
      kiro: { status: 'missing', version: null },
      hermes: { status: 'missing', version: null },
    }
    render(
      <SettingsPanel
        open={true}
        settings={emptySettings}
        aiAgentsStatus={aiAgentsStatus}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(screen.getByText('Recognized local agents')).toBeInTheDocument()
    expect(screen.getByText('Claude Code')).toBeInTheDocument()
    expect(screen.getByText('2.1.18')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Local model' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'API model' })).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Local model' }), { button: 0, ctrlKey: false })
    fireEvent.change(screen.getByLabelText('Model ID'), { target: { value: 'llama3.2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Test model' }))
    expect(await screen.findByText('Connection works. The model replied successfully.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add local model' })).toBeInTheDocument()
    expect(screen.queryByText('Recognized local agents')).not.toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'API model' }), { button: 0, ctrlKey: false })
    expect(screen.getByRole('button', { name: 'Add API model' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add local model' })).not.toBeInTheDocument()
    const providerButton = screen.getByText('OpenAI').closest('button')
    if (!providerButton) throw new Error('Provider selector button was not rendered')
    fireEvent.pointerDown(providerButton, { button: 0, pointerType: 'mouse' })
    fireEvent.click(screen.getByRole('option', { name: 'Gemini' }))
    expect(screen.getByDisplayValue('Gemini')).toBeInTheDocument()
    expect(screen.getByDisplayValue('https://generativelanguage.googleapis.com/v1beta/openai')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('gemini-2.5-flash')).toBeInTheDocument()
  })

  it('supports API key storage for local model providers', async () => {
    renderOpenSettings()

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Local model' }), { button: 0, ctrlKey: false })
    expect(screen.getByText('Local providers are called from this device. If your local server requires a key, save it locally or read it from an environment variable.')).toBeInTheDocument()
    expect(screen.getByText('API key storage')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Model ID'), { target: { value: 'local-llama' } })
    const keyStorageButton = screen.getByText('No key').closest('button')
    if (!keyStorageButton) throw new Error('Key storage selector button was not rendered')
    fireEvent.pointerDown(keyStorageButton, { button: 0, pointerType: 'mouse' })
    fireEvent.click(screen.getByRole('option', { name: 'Save locally in Tolaria' }))
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'lm-secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add local model' }))
    await waitFor(() => expect(screen.getByText('Ollama · local-llama')).toBeInTheDocument())
    saveSettingsPanel()

    expectSettingsSaved({
      ai_model_providers: [
        expect.objectContaining({
          kind: 'ollama',
          api_key_storage: 'local_file',
          api_key_env_var: null,
          models: [expect.objectContaining({ id: 'local-llama' })],
        }),
      ],
    })
  })

  it('lets users disable AI surfaces without showing missing-agent setup', () => {
    render(
      <SettingsPanel
        open={true}
        settings={{ ...emptySettings, ai_features_enabled: false }}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(within(screen.getByTestId('settings-ai-features-enabled')).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    expect(screen.queryByText('Recognized local agents')).not.toBeInTheDocument()

    fireEvent.click(within(screen.getByTestId('settings-ai-features-enabled')).getByRole('switch'))
    saveSettingsPanel()

    expectSettingsSaved({ ai_features_enabled: true })
  })

  it('updates the draft language when stored settings finish loading', () => {
    const { rerender } = render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    rerender(
      <SettingsPanel
        open={true}
        settings={{ ...emptySettings, ui_language: 'zh-CN' }}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(screen.getByText('设置')).toBeInTheDocument()
    expect(screen.queryByText('Settings')).not.toBeInTheDocument()
  }, 10_000)

  it('calls onSave with stable defaults on save', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.click(screen.getByTestId('settings-save'))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      auto_pull_interval_minutes: 5,
      autogit_enabled: false,
      autogit_idle_threshold_seconds: 90,
      autogit_inactive_threshold_seconds: 30,
      release_channel: null,
      automatic_update_checks_enabled: null,
      theme_mode: 'light',
      date_display_format: 'friendly',
      note_width_mode: 'normal',
      sidebar_type_pluralization_enabled: true,
      hide_gitignored_files: true,
      all_notes_show_pdfs: false,
      all_notes_show_images: false,
      all_notes_show_unsupported: false,
      multi_workspace_enabled: false,
    }))
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps vault identity management hidden until multiple vaults are enabled', () => {
    const onUpdateWorkspaceIdentity = vi.fn()
    const onReorderVaults = vi.fn()
    render(
      <SettingsPanel
        open={true}
        settings={emptySettings}
        vaults={workspaceVaults}
        defaultWorkspacePath="/personal"
        onSave={onSave}
        onReorderVaults={onReorderVaults}
        onUpdateWorkspaceIdentity={onUpdateWorkspaceIdentity}
        onClose={onClose}
      />,
    )

    expect(screen.getAllByText('Vaults').length).toBeGreaterThan(0)
    expect(screen.queryByTestId('settings-workspace-row-personal')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('switch', { name: 'Use multiple vaults at the same time' }))

    expect(screen.getByTestId('settings-workspace-row-personal')).toBeInTheDocument()
    expect(screen.getByLabelText('Vault name for Personal Notes')).toBeInTheDocument()
    const labelInput = screen.getByLabelText('Vault label for Personal Notes') as HTMLInputElement
    expect(labelInput).toHaveValue('PN')
    const slugInput = screen.getByLabelText('Vault slug for Personal Notes') as HTMLInputElement
    expect(slugInput).toBeInTheDocument()
    expect(slugInput.readOnly).toBe(false)
    expect(screen.getAllByLabelText('The display name shown in menus, settings, and vault selectors.').length).toBeGreaterThan(0)
    expect(screen.getAllByLabelText('The short initials shown on notes, search results, breadcrumbs, and vault badges.').length).toBeGreaterThan(0)
    expect(screen.getAllByLabelText('The stable prefix used in cross-vault links and relationships. Editing it updates generated and incoming links.').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Make Default' })).toHaveAttribute('data-variant', 'secondary')
    expect(within(screen.getByTestId('settings-workspace-row-personal')).getByRole('button', { name: 'Purple' }).getAttribute('style')).toContain('2px solid var(--foreground)')
    expect(screen.getByRole('button', { name: 'Move vault Personal Notes up' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Move vault Personal Notes down' }))
    expect(onReorderVaults).toHaveBeenCalledWith(['/team', '/personal'])

    editWorkspaceNameAndLabel(onUpdateWorkspaceIdentity)
    editWorkspaceSlug(onUpdateWorkspaceIdentity)

    saveSettingsPanel()

    expectSettingsSaved({ multi_workspace_enabled: true })
  })

  it('confirms before removing a non-default vault from settings', () => {
    const onRemoveVault = vi.fn()
    render(
      <SettingsPanel
        open={true}
        settings={{ ...emptySettings, multi_workspace_enabled: true }}
        vaults={workspaceVaults}
        defaultWorkspacePath="/personal"
        onSave={onSave}
        onRemoveVault={onRemoveVault}
        onUpdateWorkspaceIdentity={vi.fn()}
        onClose={onClose}
      />,
    )

    expect(screen.getByRole('button', { name: 'Remove vault Personal Notes' })).toBeDisabled()
    const teamRow = screen.getByTestId('settings-workspace-row-team')
    fireEvent.click(within(teamRow).getByRole('button', { name: 'Remove vault Team Vault' }))

    const confirmation = within(teamRow).getByTestId('settings-workspace-remove-confirm-team')
    expect(screen.queryByTestId('confirm-delete-dialog')).not.toBeInTheDocument()
    expect(confirmation).toHaveTextContent('Remove vault?')
    expect(confirmation).toHaveTextContent("This removes Team Vault from Tolaria's vault list. Files on disk are not deleted.")

    fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel' }))
    expect(onRemoveVault).not.toHaveBeenCalled()
    expect(within(teamRow).queryByTestId('settings-workspace-remove-confirm-team')).not.toBeInTheDocument()

    fireEvent.click(within(teamRow).getByRole('button', { name: 'Remove vault Team Vault' }))
    fireEvent.click(within(teamRow).getByRole('button', { name: 'Remove vault' }))

    expect(onRemoveVault).toHaveBeenCalledWith('/team')
  })

  it('saves Gitignored content visibility immediately for keyboard close', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.click(screen.getByTestId('settings-hide-gitignored-files'))
    fireEvent.keyDown(screen.getByTestId('settings-panel'), { key: 'Escape' })

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      hide_gitignored_files: false,
    }))
    expect(onClose).toHaveBeenCalled()
  })

  it('renders All Notes file visibility switches off by default', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    expect(screen.getByText('Show PDFs')).toBeInTheDocument()
    expect(within(screen.getByTestId('settings-all-notes-show-pdfs')).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    expect(within(screen.getByTestId('settings-all-notes-show-images')).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    expect(within(screen.getByTestId('settings-all-notes-show-unsupported')).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  })

  it('preserves saved All Notes file visibility switches', () => {
    render(
      <SettingsPanel
        open={true}
        settings={{
          ...emptySettings,
          all_notes_show_pdfs: true,
          all_notes_show_images: true,
          all_notes_show_unsupported: false,
        }}
        onSave={onSave}
        onClose={onClose}
      />
    )

    expect(within(screen.getByTestId('settings-all-notes-show-pdfs')).getByRole('switch')).toHaveAttribute('aria-checked', 'true')
    expect(within(screen.getByTestId('settings-all-notes-show-images')).getByRole('switch')).toHaveAttribute('aria-checked', 'true')
    expect(within(screen.getByTestId('settings-all-notes-show-unsupported')).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  })

  it('saves All Notes file visibility immediately before Escape close', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    const pdfSwitch = within(screen.getByTestId('settings-all-notes-show-pdfs')).getByRole('switch')
    fireEvent.click(pdfSwitch)
    fireEvent.keyDown(screen.getByTestId('settings-panel'), { key: 'Escape' })

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      all_notes_show_pdfs: true,
      all_notes_show_images: false,
      all_notes_show_unsupported: false,
    }))
    expect(onClose).toHaveBeenCalled()
  })

  it('tracks All Notes visibility toggles with categorical metadata only', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    fireEvent.click(within(screen.getByTestId('settings-all-notes-show-images')).getByRole('switch'))

    expect(trackEventMock).toHaveBeenCalledWith('all_notes_visibility_changed', {
      category: 'images',
      enabled: 1,
    })
    expect(trackEventMock).not.toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ path: expect.any(String) }),
    )
  })
  })

  it('calls onClose when Cancel is clicked', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )
    fireEvent.click(screen.getByText('Cancel'))
    expect(onClose).toHaveBeenCalled()
  })

  it('calls onClose when close button is clicked', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )
    fireEvent.click(screen.getByTitle('Close settings'))
    expect(onClose).toHaveBeenCalled()
  })

  it('calls onClose on Escape key', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )
    fireEvent.keyDown(screen.getByTestId('settings-panel'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('saves on Cmd+Enter', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )
    fireEvent.keyDown(screen.getByTestId('settings-panel'), { key: 'Enter', metaKey: true })

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      auto_pull_interval_minutes: 5,
    }))
  })

  it('calls onClose when clicking backdrop', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )
    fireEvent.click(screen.getByTestId('settings-panel'))
    expect(onClose).toHaveBeenCalled()
  })

  it('shows keyboard shortcut hint in footer', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )
    expect(screen.getByText(/to open settings/)).toBeInTheDocument()
  })

  it('keeps Tab focus inside the settings panel', () => {
    render(
      <>
        <button type="button" data-testid="background-action">Background</button>
        <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
      </>
    )

    const backgroundAction = screen.getByTestId('background-action')
    const closeButton = screen.getByTitle('Close settings')
    const saveButton = screen.getByTestId('settings-save')

    backgroundAction.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(closeButton).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(saveButton).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Tab' })
    expect(closeButton).toHaveFocus()
  })

  it('does not trap focus away from a portaled settings dropdown', () => {
    render(
      <SettingsPanel open={true} settings={emptySettings} onSave={onSave} onClose={onClose} />
    )

    act(() => {
      fireEvent.pointerDown(screen.getByTestId('settings-default-ai-agent'), { button: 0, pointerType: 'mouse' })
    })
    const option = screen.getByRole('option', { name: /Codex/i })
    act(() => {
      option.focus()
    })

    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    act(() => {
      document.dispatchEvent(event)
    })

    expect(event.defaultPrevented).toBe(false)
    expect(screen.getByTitle('Close settings')).not.toHaveFocus()
    expect(screen.getByTestId('settings-save')).not.toHaveFocus()
  })

  it('copies the MCP config from the AI Agents section', () => {
    const onCopyMcpConfig = vi.fn()
    render(
      <SettingsPanel
        open={true}
        settings={emptySettings}
        onSave={onSave}
        onCopyMcpConfig={onCopyMcpConfig}
        onClose={onClose}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Copy MCP config' }))

    expect(onCopyMcpConfig).toHaveBeenCalledOnce()
  })
})
