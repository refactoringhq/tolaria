import { localizedStreamError } from '../localizedStreamError'
import type { TranslationKey } from '../i18n'
import type { AgentStreamCallbacks } from '../../utils/streamAiAgent'
import { AccountAiError, streamAccountAiChat, type AccountAiChatEvent, type AccountAiErrorCode } from './accountAiApi'
import { trackAccountAiChatFinished } from './accountAiAnalytics'
import { getAccountAi } from './accountAiStore'

export interface AccountAiStreamRequest {
  message: string
  systemPrompt?: string
  callbacks: AgentStreamCallbacks
  signal?: AbortSignal
}

const ERROR_KEYS = new Map<AccountAiErrorCode, TranslationKey>([
  ['no_key', 'ai.accountModel.error.noKey'],
  ['invalid_key', 'ai.accountModel.error.invalidKey'],
  ['no_credit', 'ai.accountModel.error.noCredit'],
  ['rate_limited', 'ai.accountModel.error.rateLimited'],
  ['provider_failed', 'ai.accountModel.error.providerFailed'],
  ['unavailable', 'ai.accountModel.error.unavailable'],
])

/** The stream error the chat shows for a failed request: what went wrong and where to fix it. */
export function accountAiStreamError(code: AccountAiErrorCode): string {
  return localizedStreamError(ERROR_KEYS.get(code) ?? 'ai.accountModel.error.failed')
}

function fail(callbacks: AgentStreamCallbacks, code: AccountAiErrorCode): void {
  trackAccountAiChatFinished(code)
  callbacks.onError(accountAiStreamError(code))
}

function codeOf(error: unknown): AccountAiErrorCode {
  return error instanceof AccountAiError ? error.code : 'failed'
}

/** A page that knows the account has no model fails at once, without a request. */
function knownMissingModel(): boolean {
  const account = getAccountAi()
  return account.status === 'available' && account.model === null
}

/**
 * Relays the text until `Done`; the error code when the stream fails, stops before `Done`, or
 * ends without any text (the provider gave no answer).
 */
async function relayEvents(events: AsyncIterable<AccountAiChatEvent>, callbacks: AgentStreamCallbacks): Promise<AccountAiErrorCode | null> {
  let answered = false
  for await (const event of events) {
    if (event.kind === 'TextDelta') {
      answered ||= event.text.trim().length > 0
      callbacks.onText(event.text)
    }
    if (event.kind === 'Error') return event.code
    if (event.kind === 'Done') return answered ? null : 'provider_failed'
  }
  return 'provider_failed'
}

/**
 * One chat turn with the account's model (TOL-423). The front adds the key and calls the
 * provider; this only relays its text. Any failure ends the turn with an error and no text is
 * made up in its place.
 */
export async function streamAccountAiModel({ message, systemPrompt, callbacks, signal }: AccountAiStreamRequest): Promise<void> {
  if (knownMissingModel()) {
    fail(callbacks, 'no_key')
    return
  }
  try {
    const failure = await relayEvents(streamAccountAiChat({ message, system: systemPrompt || null, signal }), callbacks)
    if (failure) {
      fail(callbacks, failure)
      return
    }
    trackAccountAiChatFinished('done')
    callbacks.onDone()
  } catch (error) {
    if (!signal?.aborted) fail(callbacks, codeOf(error))
  }
}
