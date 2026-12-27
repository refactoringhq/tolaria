import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AI_AGENT_DEFINITIONS } from '../lib/aiAgents'
import { useCommandRegistry } from './useCommandRegistry'
import { findCommand, makeConfig } from './useCommandRegistry.testUtils'

function registeredCommand(id: string, overrides: Record<string, unknown> = {}) {
  const { result } = renderHook(() => useCommandRegistry(makeConfig(overrides)))
  return findCommand(result.current, id)
}

function agentsStatus(installed: string[]) {
  return Object.fromEntries(AI_AGENT_DEFINITIONS.map(({ id }) => [
    id,
    installed.includes(id) ? { status: 'installed', version: '1.0.0' } : { status: 'missing', version: null },
  ]))
}

describe('install-mcp command', () => {
  it.each([
    ['not_installed', 'Set Up External AI Tools…'],
    ['installed', 'Manage External AI Tools…'],
  ])('is enabled when mcpStatus is %s and a handler is provided', (mcpStatus, label) => {
    const cmd = registeredCommand('install-mcp', { mcpStatus, onInstallMcp: vi.fn() })
    expect(cmd?.enabled).toBe(true)
    expect(cmd?.label).toBe(label)
  })

  it('is enabled even when mcpStatus is checking', () => {
    expect(registeredCommand('install-mcp', { mcpStatus: 'checking', onInstallMcp: vi.fn() })?.enabled).toBe(true)
  })

  it('is left out without a handler', () => {
    expect(registeredCommand('install-mcp', { mcpStatus: 'not_installed' })?.enabled).toBe(false)
  })

  it('has setup keywords for discoverability', () => {
    const cmd = registeredCommand('install-mcp', { mcpStatus: 'installed', onInstallMcp: vi.fn() })
    expect(cmd?.keywords).toEqual(expect.arrayContaining(['setup', 'external', 'mcp', 'cursor']))
  })

  it('executes onInstallMcp callback', () => {
    const onInstallMcp = vi.fn()
    registeredCommand('install-mcp', { mcpStatus: 'installed', onInstallMcp })?.execute()
    expect(onInstallMcp).toHaveBeenCalled()
  })

  it('is in Settings group', () => {
    expect(registeredCommand('install-mcp', { mcpStatus: 'installed', onInstallMcp: vi.fn() })?.group).toBe('Settings')
  })
})

describe('open-docs command', () => {
  it('opens the documentation from the Settings group', () => {
    const onOpenDocs = vi.fn()
    const cmd = registeredCommand('open-docs', { onOpenDocs })
    expect(cmd).toMatchObject({ label: 'Open documentation', group: 'Settings', enabled: true })
    cmd?.execute()
    expect(onOpenDocs).toHaveBeenCalledOnce()
  })

  it('is left out without a handler', () => {
    expect(registeredCommand('open-docs')?.enabled).toBe(false)
  })
})

describe('reload-vault command', () => {
  it('is present in Settings group', () => {
    const cmd = registeredCommand('reload-vault', { onReloadVault: vi.fn() })
    expect(cmd?.group).toBe('Settings')
    expect(cmd?.label).toBe('Reload Vault')
  })

  it('is enabled when onReloadVault is provided', () => {
    expect(registeredCommand('reload-vault', { onReloadVault: vi.fn() })?.enabled).toBe(true)
  })

  it('is disabled when onReloadVault is not provided', () => {
    expect(registeredCommand('reload-vault')?.enabled).toBe(false)
  })

  it('executes onReloadVault callback', () => {
    const onReloadVault = vi.fn()
    registeredCommand('reload-vault', { onReloadVault })?.execute()
    expect(onReloadVault).toHaveBeenCalled()
  })

  it('has searchable keywords', () => {
    const cmd = registeredCommand('reload-vault', { onReloadVault: vi.fn() })
    expect(cmd?.keywords).toEqual(expect.arrayContaining(['reload', 'refresh', 'rescan']))
  })
})

describe('AI agent switch commands', () => {
  function switchCommands(installed: string[], onSetDefaultAiAgent = vi.fn()) {
    const config = makeConfig({ aiAgentsStatus: agentsStatus(installed), selectedAiAgent: 'claude_code', onSetDefaultAiAgent })
    const { result } = renderHook(() => useCommandRegistry(config))
    return result.current.filter(({ id }) => id.startsWith('switch-ai-agent-') || id === 'switch-default-ai-agent')
  }

  it('are there for each installed alternative', () => {
    const onSetDefaultAiAgent = vi.fn()
    const commands = switchCommands(['claude_code', 'codex', 'copilot', 'opencode', 'pi', 'antigravity'], onSetDefaultAiAgent)

    expect(commands.map(({ id }) => id).sort()).toEqual([
      'switch-ai-agent-antigravity',
      'switch-ai-agent-codex',
      'switch-ai-agent-copilot',
      'switch-ai-agent-opencode',
      'switch-ai-agent-pi',
    ])
    const codex = findCommand(commands, 'switch-ai-agent-codex')
    expect(codex?.label).toBe('Switch AI Agent to Codex')

    codex?.execute()
    expect(onSetDefaultAiAgent).toHaveBeenCalledWith('codex')
  })

  it('are left out when no other agent is installed', () => {
    expect(switchCommands(['claude_code'])).toEqual([])
  })
})
