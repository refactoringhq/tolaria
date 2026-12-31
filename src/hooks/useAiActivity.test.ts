import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAiActivity, type AiActivityCallbacks } from './useAiActivity'

const bridgeToken = vi.hoisted(() => ({ value: 'launch-token' as string | null }))

vi.mock('../mock-tauri', () => ({
  isTauri: () => false,
  mockInvoke: vi.fn(async (command: string) => (
    command === 'get_mcp_bridge_token' ? bridgeToken.value : null
  )),
}))

class MockWebSocket {
  static latest: MockWebSocket | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  close = vi.fn()
  url: string

  constructor(url: string) {
    this.url = url
    MockWebSocket.latest = this
  }
}

beforeEach(() => {
  bridgeToken.value = 'launch-token'
  MockWebSocket.latest = null
  vi.stubGlobal('WebSocket', MockWebSocket)
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function renderAiActivity(callbacks?: AiActivityCallbacks, hasMcpServer?: boolean) {
  const rendered = renderHook(() => useAiActivity(callbacks, hasMcpServer))
  await act(async () => { await Promise.resolve() })
  return rendered
}

function sendWsMessage(data: Record<string, unknown>) {
  MockWebSocket.latest?.onmessage?.(new MessageEvent('message', { data: JSON.stringify(data) }))
}

describe('useAiActivity', () => {
  it('initializes with null highlight', async () => {
    const { result } = await renderAiActivity()
    expect(result.current.highlightElement).toBeNull()
    expect(result.current.highlightPath).toBeNull()
  })

  it('connects to ws://localhost:9711 with the bridge token Tolaria created', async () => {
    await renderAiActivity()
    expect(MockWebSocket.latest).not.toBeNull()
    expect(MockWebSocket.latest?.url).toBe('ws://localhost:9711/?token=launch-token')
  })

  it('connects without a token when the app has none (browser mode)', async () => {
    bridgeToken.value = null
    await renderAiActivity()
    expect(MockWebSocket.latest?.url).toBe('ws://localhost:9711')
  })

  it('leaves this computer alone where the app has no MCP server', async () => {
    const { result } = await renderAiActivity({}, false)
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(MockWebSocket.latest).toBeNull()
    expect(result.current).toEqual({ highlightElement: null, highlightPath: null })
  })

  it('sets highlight on ui_action highlight message', async () => {
    const { result } = await renderAiActivity()
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'highlight', element: 'editor', path: '/vault/test.md' })
    })
    expect(result.current.highlightElement).toBe('editor')
    expect(result.current.highlightPath).toBe('/vault/test.md')
  })

  it('auto-clears highlight after 800ms', async () => {
    const { result } = await renderAiActivity()
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'highlight', element: 'tab', path: '/vault/note.md' })
    })
    expect(result.current.highlightElement).toBe('tab')
    act(() => { vi.advanceTimersByTime(800) })
    expect(result.current.highlightElement).toBeNull()
    expect(result.current.highlightPath).toBeNull()
  })

  it('resets timer on repeated highlight messages', async () => {
    const { result } = await renderAiActivity()
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'highlight', element: 'editor' })
    })
    act(() => { vi.advanceTimersByTime(500) })
    // Second message resets the timer
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'highlight', element: 'notelist' })
    })
    expect(result.current.highlightElement).toBe('notelist')
    act(() => { vi.advanceTimersByTime(500) })
    // Still active — only 500ms since the second message
    expect(result.current.highlightElement).toBe('notelist')
    act(() => { vi.advanceTimersByTime(300) })
    expect(result.current.highlightElement).toBeNull()
  })

  it('ignores non-ui_action messages', async () => {
    const { result } = await renderAiActivity()
    act(() => {
      sendWsMessage({ type: 'other', action: 'highlight', element: 'editor' })
    })
    expect(result.current.highlightElement).toBeNull()
  })

  it('ignores malformed JSON', async () => {
    const { result } = await renderAiActivity()
    act(() => {
      MockWebSocket.latest?.onmessage?.(new MessageEvent('message', { data: 'not json' }))
    })
    expect(result.current.highlightElement).toBeNull()
  })

  it('closes WebSocket on unmount', async () => {
    const { unmount } = await renderAiActivity()
    unmount()
    expect(MockWebSocket.latest?.close).toHaveBeenCalled()
  })

  it('handles highlight with no path', async () => {
    const { result } = await renderAiActivity()
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'highlight', element: 'properties' })
    })
    expect(result.current.highlightElement).toBe('properties')
    expect(result.current.highlightPath).toBeNull()
  })

  it('calls onOpenNote callback on open_note action', async () => {
    const onOpenNote = vi.fn()
    await renderAiActivity({ onOpenNote })
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'open_note', path: 'project/foo.md' })
    })
    expect(onOpenNote).toHaveBeenCalledWith('project/foo.md')
  })

  it('calls onOpenTab callback on open_tab action', async () => {
    const onOpenTab = vi.fn()
    await renderAiActivity({ onOpenTab })
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'open_tab', path: 'note/bar.md' })
    })
    expect(onOpenTab).toHaveBeenCalledWith('note/bar.md')
  })

  it('calls onSetFilter callback on set_filter action', async () => {
    const onSetFilter = vi.fn()
    await renderAiActivity({ onSetFilter })
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'set_filter', filterType: 'Project' })
    })
    expect(onSetFilter).toHaveBeenCalledWith('Project')
  })

  it('calls onVaultChanged callback on vault_changed action', async () => {
    const onVaultChanged = vi.fn()
    await renderAiActivity({ onVaultChanged })
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'vault_changed', path: 'note/new.md' })
    })
    expect(onVaultChanged).toHaveBeenCalledWith('note/new.md')
  })

  it('calls onVaultRegistryChanged on vault_registry_changed action', async () => {
    const onVaultRegistryChanged = vi.fn()
    await renderAiActivity({ onVaultRegistryChanged })
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'vault_registry_changed', path: '/vault/new', registrationType: 'attach' })
    })
    expect(onVaultRegistryChanged).toHaveBeenCalledWith('/vault/new')
  })

  it('does not call onOpenNote when path is missing', async () => {
    const onOpenNote = vi.fn()
    await renderAiActivity({ onOpenNote })
    act(() => {
      sendWsMessage({ type: 'ui_action', action: 'open_note' })
    })
    expect(onOpenNote).not.toHaveBeenCalled()
  })

  it('reconnects on close after delay', async () => {
    await renderAiActivity()
    const firstWs = MockWebSocket.latest
    act(() => { firstWs?.onclose?.() })
    await act(async () => {
      vi.advanceTimersByTime(3000)
      await Promise.resolve()
    })
    expect(MockWebSocket.latest).not.toBe(firstWs)
    expect(MockWebSocket.latest?.url).toBe('ws://localhost:9711/?token=launch-token')
  })
})
