import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  accountAiActive,
  getAccountAi,
  refreshAccountAi,
  removeAccountAi,
  resetAccountAiForTests,
  saveAccountAi,
  subscribeAccountAi,
} from './accountAiStore'

type RemoteWindow = { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

const MODEL = { provider: 'open_ai', modelId: 'gpt-4.1-mini', keyHint: 'abcd' }

function useRemote(): void {
  Object.assign(window as RemoteWindow, { TOLARIA_REMOTE_URL: 'https://front.test', TOLARIA_REMOTE_TOKEN: 'via-front' })
}

beforeEach(() => {
  resetAccountAiForTests()
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete (window as RemoteWindow).TOLARIA_REMOTE_URL
  delete (window as RemoteWindow).TOLARIA_REMOTE_TOKEN
  resetAccountAiForTests()
})

describe('the account model of the page', () => {
  it('is off without a remote server, and asks nothing', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    expect(accountAiActive()).toBe(false)
    expect(getAccountAi()).toEqual({ status: 'off', model: null })
    await refreshAccountAi()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('reads the account model once it is first needed', async () => {
    useRemote()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ model: MODEL })))
    const changed = vi.fn()
    subscribeAccountAi(changed)

    expect(getAccountAi().status).toBe('unknown')
    await refreshAccountAi()

    expect(getAccountAi()).toEqual({ status: 'available', model: MODEL })
    expect(changed).toHaveBeenCalled()
  })

  it('is unavailable without the hosted API and keeps what it knew after a failed read', async () => {
    useRemote()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    await refreshAccountAi()
    expect(getAccountAi().status).toBe('unavailable')

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ model: MODEL })))
    await refreshAccountAi()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    await refreshAccountAi()
    expect(getAccountAi().model).toEqual(MODEL)
  })

  it('never lets a read that started before a save undo it', async () => {
    useRemote()
    let answerRead: (response: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answerRead = resolve })))
    const read = refreshAccountAi()

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ model: MODEL })))
    await saveAccountAi({ provider: 'open_ai', modelId: 'gpt-4.1-mini', apiKey: 'sk-abcd' })
    answerRead(Response.json({ model: null }))
    await read

    expect(getAccountAi()).toEqual({ status: 'available', model: MODEL })
  })

  it('shows a saved or removed key at once', async () => {
    useRemote()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ model: MODEL })))
    await saveAccountAi({ provider: 'open_ai', modelId: 'gpt-4.1-mini', apiKey: 'sk-abcd' })
    expect(getAccountAi()).toEqual({ status: 'available', model: MODEL })

    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    const unsubscribe = subscribeAccountAi(vi.fn())
    await removeAccountAi()
    unsubscribe()
    expect(getAccountAi()).toEqual({ status: 'available', model: null })
  })
})
