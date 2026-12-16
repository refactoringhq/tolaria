import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '../types'
import { SettingsPanel } from './SettingsPanel'

const { pickFolderMock, trackEventMock } = vi.hoisted(() => ({
  pickFolderMock: vi.fn(),
  trackEventMock: vi.fn(),
}))

vi.mock('../utils/vault-dialog', () => ({ pickFolder: pickFolderMock }))
vi.mock('../lib/telemetry', () => ({ trackEvent: trackEventMock, isAlphaBuild: () => false, isFeatureEnabled: () => false }))

const baseSettings: Settings = {
  auto_pull_interval_minutes: null,
  telemetry_consent: null,
  crash_reporting_enabled: null,
  analytics_enabled: null,
  anonymous_id: null,
  release_channel: null,
}

function renderPanel(settings: Partial<Settings> = {}) {
  const onSave = vi.fn()
  render(
    <SettingsPanel open settings={{ ...baseSettings, ...settings }} onSave={onSave} onClose={vi.fn()} />,
  )
  return { onSave }
}

function save() {
  fireEvent.click(screen.getByTestId('settings-save'))
}

describe('Settings: folders AI clients can use', () => {
  beforeEach(() => {
    pickFolderMock.mockReset()
    trackEventMock.mockReset()
  })

  it('explains that only Documents is allowed when no folder is set', () => {
    renderPanel()

    expect(screen.getByTestId('settings-mcp-allowed-roots')).toHaveTextContent('Folders AI clients can use')
    expect(screen.getByText('No folders added. AI clients can use only your Documents folder.')).toBeInTheDocument()
  })

  it('adds a picked folder and saves it without sending the path to analytics', async () => {
    pickFolderMock.mockResolvedValue('/Users/luca/Vaults')
    const { onSave } = renderPanel()

    fireEvent.click(screen.getByTestId('settings-mcp-allowed-roots-add'))
    await waitFor(() => expect(screen.getByText('/Users/luca/Vaults')).toBeInTheDocument())
    save()

    expect(pickFolderMock).toHaveBeenCalledWith('Choose a folder AI clients can use')
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ mcp_allowed_roots: ['/Users/luca/Vaults'] }))
    expect(trackEventMock).toHaveBeenCalledWith('mcp_allowed_roots_changed', { root_count: 1 })
  })

  it('ignores a cancelled picker and a folder that is already listed', async () => {
    pickFolderMock.mockResolvedValueOnce(null).mockResolvedValueOnce('/Users/luca/Vaults')
    const { onSave } = renderPanel({ mcp_allowed_roots: ['/Users/luca/Vaults'] })

    fireEvent.click(screen.getByTestId('settings-mcp-allowed-roots-add'))
    fireEvent.click(screen.getByTestId('settings-mcp-allowed-roots-add'))
    await waitFor(() => expect(pickFolderMock).toHaveBeenCalledTimes(2))
    save()

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ mcp_allowed_roots: ['/Users/luca/Vaults'] }))
    expect(trackEventMock).not.toHaveBeenCalledWith('mcp_allowed_roots_changed', expect.anything())
  })

  it('removes a folder so the default applies again', () => {
    const { onSave } = renderPanel({ mcp_allowed_roots: ['/Users/luca/Vaults', '/Volumes/Notes'] })

    fireEvent.click(screen.getByRole('button', { name: 'Remove /Users/luca/Vaults' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove /Volumes/Notes' }))
    save()

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ mcp_allowed_roots: null }))
    expect(trackEventMock).toHaveBeenCalledWith('mcp_allowed_roots_changed', { root_count: 0 })
  })
})
