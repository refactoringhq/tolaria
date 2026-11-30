import { AccountAiError, accountAiErrorCode, type AccountAiErrorCode } from './accountAiErrors'

/** One event of the chat stream, the same kinds the desktop's model stream emits (TOL-423). */
export type AccountAiChatEvent =
  | { kind: 'TextDelta'; text: string }
  | { kind: 'Error'; code: AccountAiErrorCode }
  | { kind: 'Done' }

function readJson(data: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(data)
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** One event of the stream; null for a malformed or unknown frame, which is skipped. */
function parseEvent(data: string): AccountAiChatEvent | null {
  const event = readJson(data)
  if (event?.kind === 'TextDelta' && typeof event.text === 'string') return { kind: 'TextDelta', text: event.text }
  if (event?.kind === 'Error') return { kind: 'Error', code: accountAiErrorCode(event.code) }
  if (event?.kind === 'Done') return { kind: 'Done' }
  return null
}

function dataOf(block: string): string {
  return block.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n')
}

/** The `data:` payloads of the complete server-sent events in `buffer`, and the incomplete rest. */
export function splitServerSentEvents(buffer: string): { events: string[]; rest: string } {
  const blocks = buffer.replace(/\r\n/gu, '\n').split('\n\n')
  const rest = blocks.pop() ?? ''
  return { events: blocks.map(dataOf).filter(Boolean), rest }
}

/** The stream's events as they arrive; gives up when one event grows past `maxEventChars`. */
export async function* readServerSentEvents(body: ReadableStream<Uint8Array>, maxEventChars: number): AsyncGenerator<AccountAiChatEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const { events, rest } = splitServerSentEvents(done ? `${buffer}\n\n` : buffer)
    if (rest.length > maxEventChars) throw new AccountAiError('provider_failed')
    buffer = rest
    for (const event of events.map(parseEvent)) if (event) yield event
    if (done) return
  }
}
