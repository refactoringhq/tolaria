import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { localizedStreamErrorMessage } from '../localizedStreamError'
import { resetAccountAiForTests } from './accountAiStore'
import { streamAccountAiModel } from './streamAccountAiModel'

const trackEvent = vi.fn()
vi.mock('../telemetry', () => ({ trackEvent: (...args: unknown[]) => trackEvent(...args) }))

function sse(events: object[]): Response {
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
}

function callbacks() {
  return { onText: vi.fn(), onThinking: vi.fn(), onToolStart: vi.fn(), onToolDone: vi.fn(), onError: vi.fn(), onDone: vi.fn() }
}

function shownError(cb: ReturnType<typeof callbacks>): string {
  return localizedStreamErrorMessage({ message: cb.onError.mock.calls[0][0], locale: 'en' })
}

beforeEach(() => {
  resetAccountAiForTests({ status: 'unknown', model: null })
  trackEvent.mockClear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  resetAccountAiForTests()
})

describe('a chat turn with the account model', () => {
  it('relays the answer and sends the prompt to the front', async () => {
    const fetch = vi.fn(async () => sse([{ kind: 'TextDelta', text: 'See ' }, { kind: 'TextDelta', text: '[[Plan]]' }, { kind: 'Done' }]))
    vi.stubGlobal('fetch', fetch)
    const cb = callbacks()

    await streamAccountAiModel({ message: 'When?', systemPrompt: 'ctx', callbacks: cb })

    expect(cb.onText.mock.calls.map(([text]) => text).join('')).toBe('See [[Plan]]')
    expect(cb.onDone).toHaveBeenCalledOnce()
    expect(cb.onError).not.toHaveBeenCalled()
    expect(trackEvent).toHaveBeenCalledWith('account_ai_chat_finished', { outcome: 'done' })
  })

  it('fails at once, without a request, when the account has no key', async () => {
    resetAccountAiForTests({ status: 'available', model: null })
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const cb = callbacks()

    await streamAccountAiModel({ message: 'When?', callbacks: cb })

    expect(fetch).not.toHaveBeenCalled()
    expect(shownError(cb)).toContain('No AI model key is saved')
    expect(cb.onText).not.toHaveBeenCalled()
    expect(cb.onDone).not.toHaveBeenCalled()
  })

  it('shows a rejected key as an error and no answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse([{ kind: 'Error', code: 'invalid_key' }])))
    const cb = callbacks()

    await streamAccountAiModel({ message: 'When?', callbacks: cb })

    expect(shownError(cb)).toContain('rejected the saved key')
    expect(cb.onText).not.toHaveBeenCalled()
    expect(trackEvent).toHaveBeenCalledWith('account_ai_chat_finished', { outcome: 'invalid_key' })
  })

  it('treats a stream that stops before Done as a failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse([{ kind: 'TextDelta', text: 'Half' }])))
    const cb = callbacks()

    await streamAccountAiModel({ message: 'When?', callbacks: cb })

    expect(shownError(cb)).toContain("didn't answer")
    expect(cb.onDone).not.toHaveBeenCalled()
  })

  it('treats an answer without any text as a failure, not as an empty reply', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse([{ kind: 'TextDelta', text: '  ' }, { kind: 'Done' }])))
    const cb = callbacks()

    await streamAccountAiModel({ message: 'When?', callbacks: cb })

    expect(shownError(cb)).toContain("didn't answer")
    expect(cb.onDone).not.toHaveBeenCalled()
  })

  it('shows refused and failed requests', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'rate_limited' } }, { status: 429 })))
    const refused = callbacks()
    await streamAccountAiModel({ message: 'x', callbacks: refused })
    expect(shownError(refused)).toContain('Too many AI requests')

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'no_credit' } }, { status: 502 })))
    const unpaid = callbacks()
    await streamAccountAiModel({ message: 'x', callbacks: unpaid })
    expect(shownError(unpaid)).toContain('no credit is left')

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    const failed = callbacks()
    await streamAccountAiModel({ message: 'x', callbacks: failed })
    expect(shownError(failed)).toBe('The AI request failed. Try again.')
  })

  it('stays quiet when the user stopped the turn', async () => {
    const controller = new AbortController()
    controller.abort()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('aborted', 'AbortError') }))
    const cb = callbacks()

    await streamAccountAiModel({ message: 'x', callbacks: cb, signal: controller.signal })

    expect(cb.onError).not.toHaveBeenCalled()
    expect(cb.onDone).not.toHaveBeenCalled()
  })
})
