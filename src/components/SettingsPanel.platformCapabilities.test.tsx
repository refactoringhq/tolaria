import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SettingsPanel } from './SettingsPanel'
import type { ComponentProps } from 'react'
import type { PlatformCapabilities } from '../lib/platformCapabilities'

/**
 * Tests for platform capabilities in SettingsPanel (TOL-174).
 * Verifies that desktop-only settings are hidden in web builds.
 */

const mockSettings = {
  theme: 'system' as const,
  themeMode: 'light' as const,
  contentWidth: 'readable' as const,
  dateDisplayFormat: 'relative-with-dates' as const,
  sidebarTypePluralization: true,
  hideGitignoredFiles: true,
  allNotesFileVisibility: 'show' as const,
  pullInterval: 5,
  releaseChannel: 'stable' as const,
  automaticUpdateChecksEnabled: true,
  crashReporting: false,
  analytics: false,
  aiAgentPermissionMode: 'permissive' as const,
  aiParseLargeDocuments: false,
  aiWorkspaceConversation: 'disabled' as const,
  aiAgentFunctionMode: 'full' as const,
  aiAgentWorkflowMode: 'full' as const,
  aiContextOrchestrationMode: 'enabled' as const,
  aiAgentInvocationMode: 'commands' as const,
  aiModelTargets: {},
  aiModelProviders: [],
}

const mockAiAgentsStatus = {
  agentMode: 'missing' as const,
  agents: [],
}

type SettingsPanelProps = ComponentProps<typeof SettingsPanel>

const ALL_CAPABILITIES: PlatformCapabilities = {
  git: true,
  mcp: true,
  updater: true,
  multiWindow: true,
  openCode: true,
  cliAgents: true,
}

function capabilitiesWith(overrides: Partial<PlatformCapabilities>): PlatformCapabilities {
  return { ...ALL_CAPABILITIES, ...overrides }
}

function renderSettingsPanel(props: Partial<SettingsPanelProps> = {}) {
  return render(
    <SettingsPanel
      open={true}
      settings={mockSettings}
      aiAgentsStatus={mockAiAgentsStatus}
      locale="en"
      onSave={() => {}}
      onClose={() => {}}
      {...props}
    />
  )
}

function renderWithMcpConfig(capabilities: PlatformCapabilities) {
  const mockCopyMcpConfig = () => {}
  return renderSettingsPanel({
    aiAgentsStatus: {
      agentMode: 'connected',
      agents: [],
    },
    onCopyMcpConfig: mockCopyMcpConfig,
    platformCapabilities: capabilities,
  })
}

function queryGitSection(root: ParentNode) {
  return root.querySelector('#settings-section-autogit')
}

function queryGitNavigation() {
  return screen.queryByRole('button', { name: 'Git' })
}

function queryUpdaterSettings(container: HTMLElement) {
  return {
    releaseChannelSetting: container.querySelector('[data-testid="settings-release-channel"]'),
    autoUpdateChecksSetting: container.querySelector('[data-testid="settings-automatic-update-checks"]'),
  }
}

function expectUpdaterSettingsPresent(container: HTMLElement) {
  const { releaseChannelSetting, autoUpdateChecksSetting } = queryUpdaterSettings(container)
  expect(releaseChannelSetting).toBeTruthy()
  expect(autoUpdateChecksSetting).toBeTruthy()
}

function expectUpdaterSettingsAbsent(container: HTMLElement) {
  const { releaseChannelSetting, autoUpdateChecksSetting } = queryUpdaterSettings(container)
  expect(releaseChannelSetting).toBeNull()
  expect(autoUpdateChecksSetting).toBeNull()
}

describe('SettingsPanel platform capabilities', () => {
  test('shows git section when git capability is enabled', () => {
    renderSettingsPanel({ platformCapabilities: capabilitiesWith({ git: true }), isGitVault: true })

    // Git section should be in the document
    expect(queryGitSection(document)).toBeTruthy()
    expect(queryGitNavigation()).toBeTruthy()
  })

  test('hides git section when git capability is disabled', () => {
    renderSettingsPanel({ platformCapabilities: capabilitiesWith({ git: false }), isGitVault: true })

    // Git section should not be in the document
    expect(queryGitSection(document)).toBeNull()
    expect(queryGitNavigation()).toBeNull()
  })

  test('shows updater settings when updater capability is enabled', () => {
    const { container } = renderSettingsPanel({ platformCapabilities: capabilitiesWith({ updater: true }) })

    // Updater settings should be in the document
    expectUpdaterSettingsPresent(container)
  })

  test('hides updater settings when updater capability is disabled', () => {
    const { container } = renderSettingsPanel({ platformCapabilities: capabilitiesWith({ updater: false }) })

    // Updater settings should not be in the document
    expectUpdaterSettingsAbsent(container)
  })

  test.each([
    ['enabled', true],
    ['disabled', false],
  ])('renders with mcp capability %s', (_label, mcp) => {
    const { container } = renderWithMcpConfig(capabilitiesWith({ mcp }))

    // Component should render without errors whether MCP is enabled or disabled
    expect(container).toBeTruthy()
  })

  test('handles undefined platformCapabilities gracefully', () => {
    // When platformCapabilities is undefined, all features should be shown (backwards compatibility)
    const { container } = renderSettingsPanel({ isGitVault: true })

    // Git section should be in the document (defaults to showing all features)
    expect(queryGitSection(container)).toBeTruthy()

    // Updater settings should be in the document
    expectUpdaterSettingsPresent(container)
  })

  test('web build disables all desktop-only features', () => {
    const capabilities: PlatformCapabilities = {
      git: false,
      mcp: false,
      updater: false,
      multiWindow: false,
      openCode: false,
      cliAgents: false,
    }

    const { container } = renderSettingsPanel({ platformCapabilities: capabilities, isGitVault: false })

    // Git section should not be in the document
    expect(queryGitSection(container)).toBeNull()

    // Updater settings should not be in the document
    expectUpdaterSettingsAbsent(container)
  })
})
