import { beforeEach, describe, expect, it, vi } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import { isTauri, mockInvoke } from '../mock-tauri'
import { loadMcpBridgeToken, mcpBridgeUrl } from './mcpBridgeToken'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
vi.mock('../mock-tauri', () => ({ isTauri: vi.fn(), mockInvoke: vi.fn() }))

describe('loadMcpBridgeToken', () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset()
    vi.mocked(mockInvoke).mockReset()
  })

  it('asks the desktop app for the token of this launch', async () => {
    vi.mocked(isTauri).mockReturnValue(true)
    vi.mocked(invoke).mockResolvedValue('launch-token')

    await expect(loadMcpBridgeToken()).resolves.toBe('launch-token')
    expect(invoke).toHaveBeenCalledWith('get_mcp_bridge_token')
  })

  it('has no token in browser mode', async () => {
    vi.mocked(isTauri).mockReturnValue(false)
    vi.mocked(mockInvoke).mockResolvedValue(null)

    await expect(loadMcpBridgeToken()).resolves.toBeNull()
  })

  it('has no token when the command fails', async () => {
    vi.mocked(isTauri).mockReturnValue(true)
    vi.mocked(invoke).mockRejectedValue(new Error('MCP is not available on mobile'))

    await expect(loadMcpBridgeToken()).resolves.toBeNull()
  })
})

describe('mcpBridgeUrl', () => {
  it('adds the token as a query parameter', () => {
    expect(mcpBridgeUrl('ws://localhost:9711', 'a+b/c')).toBe('ws://localhost:9711/?token=a%2Bb%2Fc')
  })

  it('leaves the URL alone without a token', () => {
    expect(mcpBridgeUrl('ws://localhost:9711', null)).toBe('ws://localhost:9711')
  })
})
