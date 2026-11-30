import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ACCOUNT_AI_LIMITS,
  AccountAiError,
  readAccountAiModel,
  removeAccountAiModel,
  saveAccountAiModel,
  splitServerSentEvents,
  streamAccountAiChat,
  type AccountAiChatEvent,
} from './accountAiApi'

const MODEL = { provider: 'anthropic', modelId: 'claude-sonnet-4-5', keyHint: '0001' }

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}

async function collect(events: AsyncIterable<AccountAiChatEvent>): Promise<AccountAiChatEvent[]> {
  const out: AccountAiChatEvent[] = []
  for await (const event of events) out.push(event)
  return out
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    return error instanceof AccountAiError ? error.code : 'not an AccountAiError'
  }
  return 'resolved'
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the account model API', () => {
  it('reads the saved model with the session cookie and never asks for the key', async () => {
    const fetch = vi.fn(async () => Response.json({ model: MODEL }))
    vi.stubGlobal('fetch', fetch)

    await expect(readAccountAiModel()).resolves.toEqual(MODEL)
    expect(fetch).toHaveBeenCalledWith('/api/ai/model', expect.objectContaining({ method: 'GET', credentials: 'same-origin', cache: 'no-store' }))
  })

  it('reads no model when none is saved or the answer is not a model', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ model: null })))
    await expect(readAccountAiModel()).resolves.toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ model: { provider: 'ollama', modelId: 'x' } })))
    await expect(readAccountAiModel()).resolves.toBeNull()
  })

  it('sends the key once when saving and keeps only what the front answers', async () => {
    const fetch = vi.fn(async () => Response.json({ model: MODEL }))
    vi.stubGlobal('fetch', fetch)

    const saved = await saveAccountAiModel({ provider: 'anthropic', modelId: 'claude-sonnet-4-5', apiKey: 'sk-secret-0001' })

    expect(saved).toEqual(MODEL)
    expect(JSON.stringify(saved)).not.toContain('sk-secret')
    expect(fetch).toHaveBeenCalledWith('/api/ai/model', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ provider: 'anthropic', modelId: 'claude-sonnet-4-5', apiKey: 'sk-secret-0001' }),
    }))
  })

  it('refuses a save outside the limits without sending anything', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const tooLong = 'k'.repeat(ACCOUNT_AI_LIMITS.apiKeyChars + 1)
    for (const request of [
      { provider: 'ollama', modelId: 'llama', apiKey: 'k' },
      { provider: 'open_ai', modelId: '  ', apiKey: 'k' },
      { provider: 'open_ai', modelId: 'gpt-4.1', apiKey: tooLong },
    ]) expect(await codeOf(saveAccountAiModel(request as never))).toBe('invalid_request')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('fails a save the front answers without a model', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ model: null })))
    expect(await codeOf(saveAccountAiModel({ provider: 'open_ai', modelId: 'gpt-4.1', apiKey: 'k' }))).toBe('failed')
  })

  it('names the front error the user can act on', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'invalid_key' } }, { status: 400 })))
    expect(await codeOf(saveAccountAiModel({ provider: 'open_ai', modelId: 'gpt-4.1', apiKey: 'k' }))).toBe('invalid_key')
  })

  it('treats a page without the API as unavailable', async () => {
    for (const status of [401, 404, 503]) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status })))
      expect(await codeOf(readAccountAiModel())).toBe('unavailable')
    }
  })

  it('fails when the network does', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    expect(await codeOf(removeAccountAiModel())).toBe('failed')
  })

  it('removes the key', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    await removeAccountAiModel()
    expect(fetch).toHaveBeenCalledWith('/api/ai/model', expect.objectContaining({ method: 'DELETE' }))
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'rate_limited' } }, { status: 429 })))
    expect(await codeOf(removeAccountAiModel())).toBe('rate_limited')
  })
})

describe('the chat stream', () => {
  it('relays text split across chunks and stops at Done', async () => {
    const fetch = vi.fn(async () => sseResponse([
      'data: {"kind":"TextDelta","text":"Per [[Pl',
      'an]]"}\n\ndata: {"kind":"TextDelta","text":"."}\r\n\r\n',
      'event: ping\n\n: comment\n\ndata: {"kind":"Unknown"}\n\ndata: {"kind":"Done"}',
    ]))
    vi.stubGlobal('fetch', fetch)

    const events = await collect(streamAccountAiChat({ message: 'When?', system: 'ctx' }))

    expect(events).toEqual([
      { kind: 'TextDelta', text: 'Per [[Plan]]' },
      { kind: 'TextDelta', text: '.' },
      { kind: 'Done' },
    ])
    expect(fetch).toHaveBeenCalledWith('/api/ai/chat', expect.objectContaining({ method: 'POST', body: JSON.stringify({ message: 'When?', system: 'ctx' }) }))
  })

  it('reports stream errors by their known code only', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(['data: {"kind":"Error","code":"invalid_key"}\n\ndata: {"kind":"Error","code":"weird"}\n\n'])))
    await expect(collect(streamAccountAiChat({ message: 'x', system: null }))).resolves.toEqual([
      { kind: 'Error', code: 'invalid_key' },
      { kind: 'Error', code: 'failed' },
    ])
  })

  it('fails before the stream when the front refuses the turn', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'no_key' } }, { status: 409 })))
    expect(await codeOf(collect(streamAccountAiChat({ message: 'x', system: null })))).toBe('no_key')
  })

  it('fails an answer without a body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 200 })))
    expect(await codeOf(collect(streamAccountAiChat({ message: 'x', system: null })))).toBe('failed')
  })

  it('skips malformed frames, so a stream without a valid Done still ends as a failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(['data: {not json\n\ndata: null\n\ndata: "Done"\n\ndata: {"kind":"TextDelta","text":"ok"}\n\n'])))
    await expect(collect(streamAccountAiChat({ message: 'x', system: null }))).resolves.toEqual([{ kind: 'TextDelta', text: 'ok' }])
  })

  it('refuses an empty or oversized turn without sending it', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect(await codeOf(collect(streamAccountAiChat({ message: ' ', system: null })))).toBe('invalid_request')
    expect(await codeOf(collect(streamAccountAiChat({ message: 'x', system: 's'.repeat(ACCOUNT_AI_LIMITS.chatChars) })))).toBe('invalid_request')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('gives up a stream whose event never ends', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse([`data: ${'x'.repeat(ACCOUNT_AI_LIMITS.eventChars + 1)}`, 'more'])))
    expect(await codeOf(collect(streamAccountAiChat({ message: 'x', system: null })))).toBe('provider_failed')
  })

  it('gives up a complete event that is too long', async () => {
    const event = JSON.stringify({ kind: 'TextDelta', text: 'x'.repeat(ACCOUNT_AI_LIMITS.eventChars) })
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse([`data: ${event}\n\n`, 'data: {"kind":"Done"}\n\n'])))
    expect(await codeOf(collect(streamAccountAiChat({ message: 'x', system: null })))).toBe('provider_failed')
  })

  it('stops downloading a stream it gives up on', async () => {
    const cancel = vi.fn()
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${'x'.repeat(ACCOUNT_AI_LIMITS.eventChars + 1)}`))
      },
      cancel,
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } })))
    expect(await codeOf(collect(streamAccountAiChat({ message: 'x', system: null })))).toBe('provider_failed')
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('splits only complete events', () => {
    expect(splitServerSentEvents('data: a\n\ndata: b\ndata: c\n\ndata: d')).toEqual({ events: ['a', 'b\nc'], rest: 'data: d' })
  })
})
