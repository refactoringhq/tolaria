/** Why an AI request failed, for a message the user can act on (TOL-423). */
export type AccountAiErrorCode =
  | 'no_key'
  | 'invalid_key'
  | 'invalid_request'
  | 'no_credit'
  | 'rate_limited'
  | 'provider_failed'
  | 'unavailable'
  | 'failed'

export class AccountAiError extends Error {
  readonly code: AccountAiErrorCode

  constructor(code: AccountAiErrorCode) {
    super(`The AI request failed: ${code}`)
    this.name = 'AccountAiError'
    this.code = code
  }
}

/** The codes the front may send; anything else is a generic failure. */
const KNOWN_ERRORS = new Set<string>(['no_key', 'invalid_key', 'invalid_request', 'no_credit', 'rate_limited', 'provider_failed'])

export function accountAiErrorCode(code: unknown): AccountAiErrorCode {
  return typeof code === 'string' && KNOWN_ERRORS.has(code) ? (code as AccountAiErrorCode) : 'failed'
}

/** Statuses that mean there is no AI API for this page: not signed in, no route, or no service. */
const UNAVAILABLE_STATUSES = new Set([401, 404, 503])

/** The error a refused response stands for, from its JSON `error.code` and its status. */
export async function accountAiErrorOf(response: Response): Promise<AccountAiError> {
  const body = (await response.json().catch(() => null)) as { error?: { code?: unknown } } | null
  const code = accountAiErrorCode(body?.error?.code)
  const unavailable = code === 'failed' && UNAVAILABLE_STATUSES.has(response.status)
  return new AccountAiError(unavailable ? 'unavailable' : code)
}

/** The response when the front accepted the request; its error otherwise. */
export async function ensureOk(response: Response): Promise<Response> {
  if (response.ok) return response
  throw await accountAiErrorOf(response)
}
