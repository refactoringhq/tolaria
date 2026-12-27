/**
 * The hosted front end's AI model API (TOL-423, ADR 0316): `/api/ai/*` on the page's own origin,
 * with the session cookie. The front stores one model key per account and makes the model calls
 * itself, so the key is sent here once, when it is saved, and never read back.
 * See `docs/web/ai-chat-api.md` for the contract.
 */

import { accountFetch } from '../account/accountFetch'
import { AccountAiError, ensureOk } from './accountAiErrors'
import { readServerSentEvents, type AccountAiChatEvent } from './accountAiEvents'
import {
  ACCOUNT_AI_LIMITS,
  parseAccountAiModel,
  validChatTurn,
  validModelRequest,
  type AccountAiChatTurn,
  type AccountAiModel,
  type AccountAiModelRequest,
} from './accountAiRequests'

export { AccountAiError, accountAiErrorCode, type AccountAiErrorCode } from './accountAiErrors'
export { splitServerSentEvents, type AccountAiChatEvent } from './accountAiEvents'
export { ACCOUNT_AI_LIMITS, ACCOUNT_AI_PROVIDERS, type AccountAiModel, type AccountAiModelRequest, type AccountAiProvider } from './accountAiRequests'

const MODEL = '/api/ai/model'
const CHAT = '/api/ai/chat'

/** The only routes this module calls: the AI API of the page's own origin. */
const AI_ROUTES = new Set([MODEL, CHAT])

function send(path: string, init: RequestInit): Promise<Response> {
  if (AI_ROUTES.has(path)) {
    return accountFetch(path, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json', ...init.headers },
    }).catch(() => Promise.reject(new AccountAiError('failed')))
  }
  return Promise.reject(new AccountAiError('failed'))
}

async function modelCall(init: RequestInit): Promise<AccountAiModel | null> {
  const response = await ensureOk(await send(MODEL, init))
  return parseAccountAiModel(await response.json().catch(() => null))
}

/** The account's saved model, or null when none is saved. */
export function readAccountAiModel(): Promise<AccountAiModel | null> {
  return modelCall({ method: 'GET' })
}

/** Saves the model and its key on the account; the answer names the model without the key. */
export async function saveAccountAiModel(request: AccountAiModelRequest): Promise<AccountAiModel> {
  const valid = validModelRequest(request)
  if (!valid) throw new AccountAiError('invalid_request')
  const model = await modelCall({ method: 'PUT', body: JSON.stringify(valid) })
  if (!model) throw new AccountAiError('failed')
  return model
}

/** Deletes the account's key; chat then fails with `no_key` until a new one is saved. */
export async function removeAccountAiModel(): Promise<void> {
  await ensureOk(await send(MODEL, { method: 'DELETE' }))
}

export interface AccountAiChatRequest extends AccountAiChatTurn {
  signal?: AbortSignal
}

/** Streams one chat turn through the front, which adds the account's key and calls the model. */
export async function* streamAccountAiChat({ message, system, signal }: AccountAiChatRequest): AsyncGenerator<AccountAiChatEvent> {
  if (!validChatTurn({ message, system })) throw new AccountAiError('invalid_request')
  const { body } = await ensureOk(await send(CHAT, { method: 'POST', body: JSON.stringify({ message, system }), signal }))
  if (!body) throw new AccountAiError('failed')
  yield* readServerSentEvents(body, ACCOUNT_AI_LIMITS.eventChars)
}
