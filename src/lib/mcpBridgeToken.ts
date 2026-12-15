import { invoke } from '@tauri-apps/api/core'
import { isTauri, mockInvoke } from '../mock-tauri'

const BRIDGE_TOKEN_COMMAND = 'get_mcp_bridge_token'
const BRIDGE_TOKEN_PARAM = 'token'

/**
 * The per-launch secret the local MCP WebSocket bridges require from every
 * client. Null when the app cannot provide one (browser mode, mobile).
 */
export function loadMcpBridgeToken(): Promise<string | null> {
  const request = isTauri()
    ? invoke<string>(BRIDGE_TOKEN_COMMAND)
    : mockInvoke<string | null>(BRIDGE_TOKEN_COMMAND)
  return Promise.resolve(request)
    .then((token) => token || null)
    .catch(() => null)
}

export function mcpBridgeUrl(baseUrl: string, token: string | null): string {
  if (!token) return baseUrl
  const url = new URL(baseUrl)
  url.searchParams.set(BRIDGE_TOKEN_PARAM, token)
  return url.toString()
}
