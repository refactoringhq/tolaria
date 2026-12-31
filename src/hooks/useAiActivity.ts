import { useState, useEffect, useRef, useCallback } from 'react'
import { loadMcpBridgeToken, mcpBridgeUrl } from '../lib/mcpBridgeToken'
import { trackEvent } from '../lib/telemetry'

export type HighlightElement = 'editor' | 'tab' | 'properties' | 'notelist' | null

export interface AiActivity {
  highlightElement: HighlightElement
  highlightPath: string | null
}

export interface AiActivityCallbacks {
  onOpenNote?: (path: string) => void
  onOpenTab?: (path: string) => void
  onSetFilter?: (type: string) => void
  onVaultChanged?: (path?: string) => void
  onVaultRegistryChanged?: (path?: string) => void
}

const WS_UI_URL = 'ws://localhost:9711'
const HIGHLIGHT_DURATION_MS = 800
const RECONNECT_DELAY_MS = 3000

type UiActionMessage = Record<string, unknown> & {
  action: string
  type: 'ui_action'
}
type StringPayloadAction = 'open_note' | 'open_tab' | 'set_filter'
type StringPayloadCallback = 'onOpenNote' | 'onOpenTab' | 'onSetFilter'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function parseUiActionMessage(event: MessageEvent): UiActionMessage | null {
  try {
    const data = JSON.parse(String(event.data))
    if (!isRecord(data) || data.type !== 'ui_action' || typeof data.action !== 'string') return null
    return data as UiActionMessage
  } catch {
    return null
  }
}

function highlightElementFromValue(value: unknown): HighlightElement {
  if (value === 'editor' || value === 'tab' || value === 'properties' || value === 'notelist') return value
  return null
}

function useLatestAiActivityCallbacks(callbacks?: AiActivityCallbacks) {
  const callbacksRef = useRef(callbacks)
  useEffect(() => { callbacksRef.current = callbacks })
  return callbacksRef
}

function useAiHighlightState() {
  const [highlightElement, setHighlightElement] = useState<HighlightElement>(null)
  const [highlightPath, setHighlightPath] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearHighlightTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
  }, [])

  const clearHighlight = useCallback(() => {
    setHighlightElement(null)
    setHighlightPath(null)
  }, [])

  const showHighlight = useCallback((message: UiActionMessage) => {
    setHighlightElement(highlightElementFromValue(message.element))
    setHighlightPath(optionalString(message.path) ?? null)
    clearHighlightTimer()
    timerRef.current = setTimeout(clearHighlight, HIGHLIGHT_DURATION_MS)
  }, [clearHighlight, clearHighlightTimer])

  return {
    clearHighlightTimer,
    highlightElement,
    highlightPath,
    showHighlight,
  }
}

function dispatchStringPayload(value: unknown, callback?: (value: string) => void): void {
  const payload = optionalString(value)
  if (payload) callback?.(payload)
}

const STRING_PAYLOAD_CALLBACKS: Record<StringPayloadAction, StringPayloadCallback> = {
  open_note: 'onOpenNote',
  open_tab: 'onOpenTab',
  set_filter: 'onSetFilter',
}

function isStringPayloadAction(action: string): action is StringPayloadAction {
  return action === 'open_note' || action === 'open_tab' || action === 'set_filter'
}

function stringPayloadValue(message: UiActionMessage): unknown {
  return message.action === 'set_filter' ? message.filterType : message.path
}

function dispatchVaultRegistryChanged(
  message: UiActionMessage,
  callbacksRef: ReturnType<typeof useLatestAiActivityCallbacks>,
): void {
  const path = optionalString(message.path)
  const registrationType = message.registrationType === 'clone' ? 'clone' : 'attach'
  trackEvent('mcp_vault_registered', { registration_type: registrationType })
  callbacksRef.current?.onVaultRegistryChanged?.(path)
  window.dispatchEvent(new CustomEvent('tolaria:vault-registry-changed', { detail: { path } }))
}

function dispatchUiActionMessage(
  message: UiActionMessage,
  callbacksRef: ReturnType<typeof useLatestAiActivityCallbacks>,
  showHighlight: (message: UiActionMessage) => void,
): void {
  if (message.action === 'highlight') {
    showHighlight(message)
    return
  }
  if (message.action === 'vault_changed') {
    callbacksRef.current?.onVaultChanged?.(optionalString(message.path))
    return
  }
  if (message.action === 'vault_registry_changed') {
    dispatchVaultRegistryChanged(message, callbacksRef)
    return
  }
  if (!isStringPayloadAction(message.action)) return

  const callbackName = STRING_PAYLOAD_CALLBACKS[message.action]
  dispatchStringPayload(stringPayloadValue(message), callbacksRef.current?.[callbackName])
}

function useUiActionMessageHandler(
  callbacksRef: ReturnType<typeof useLatestAiActivityCallbacks>,
  showHighlight: (message: UiActionMessage) => void,
) {
  return useCallback((event: MessageEvent) => {
    const message = parseUiActionMessage(event)
    if (message) dispatchUiActionMessage(message, callbacksRef, showHighlight)
  }, [callbacksRef, showHighlight])
}

function useUiActionSocket(
  handleMessage: (event: MessageEvent) => void,
  clearHighlightTimer: () => void,
  hasMcpServer: boolean,
): void {
  useEffect(() => {
    if (!hasMcpServer) return

    let ws: WebSocket | null = null
    let mounted = true
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null

    function scheduleReconnect() {
      if (mounted) reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS)
    }

    function open(token: string | null) {
      if (!mounted) return
      try {
        ws = new WebSocket(mcpBridgeUrl(WS_UI_URL, token))
        ws.onmessage = handleMessage
        ws.onclose = scheduleReconnect
        ws.onerror = () => { /* Silent — bridge may not be running */ }
      } catch {
        scheduleReconnect()
      }
    }

    function connect() {
      if (mounted) void loadMcpBridgeToken().then(open)
    }

    connect()

    return () => {
      mounted = false
      ws?.close()
      clearHighlightTimer()
      if (reconnectTimer) clearTimeout(reconnectTimer)
    }
  }, [clearHighlightTimer, handleMessage, hasMcpServer])
}

/**
 * Listens on the UI WebSocket bridge (port 9711), sending the bridge token
 * Tolaria created for this launch, for UI action events
 * from the MCP server. Handles highlight, open_note, open_tab, set_filter,
 * and vault_changed actions. Without an MCP server next to the app, as in a
 * browser, it opens no socket: the port would be one on the visitor's computer.
 */
export function useAiActivity(callbacks?: AiActivityCallbacks, hasMcpServer = true): AiActivity {
  const callbacksRef = useLatestAiActivityCallbacks(callbacks)
  const {
    clearHighlightTimer,
    highlightElement,
    highlightPath,
    showHighlight,
  } = useAiHighlightState()
  const handleMessage = useUiActionMessageHandler(callbacksRef, showHighlight)

  useUiActionSocket(handleMessage, clearHighlightTimer, hasMcpServer)

  return { highlightElement, highlightPath }
}
