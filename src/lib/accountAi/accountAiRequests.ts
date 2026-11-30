/** What the page may send to the front's AI API (TOL-423, docs/web/ai-chat-api.md "Limits"). */

/** The providers a web account can use: hosted APIs only, never a custom or local endpoint. */
export const ACCOUNT_AI_PROVIDERS = ['anthropic', 'open_ai', 'gemini', 'open_router'] as const
export type AccountAiProvider = (typeof ACCOUNT_AI_PROVIDERS)[number]

/** Limits the front enforces too; checked here before anything is sent. */
export const ACCOUNT_AI_LIMITS = {
  modelIdChars: 200,
  apiKeyChars: 1_000,
  /** The message and the system prompt together. */
  chatChars: 1_000_000,
  /** The longest server-sent event the page buffers before giving the stream up. */
  eventChars: 1_000_000,
} as const

/** The account's model, as the front reports it: never the key, only its last characters. */
export interface AccountAiModel {
  provider: AccountAiProvider
  modelId: string
  keyHint: string
}

export interface AccountAiModelRequest {
  provider: AccountAiProvider
  modelId: string
  apiKey: string
}

export interface AccountAiChatTurn {
  message: string
  system: string | null
}

export function isAccountAiProviderId(value: unknown): value is AccountAiProvider {
  return ACCOUNT_AI_PROVIDERS.includes(value as AccountAiProvider)
}

function boundedText(value: unknown, maxChars: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length > 0 && text.length <= maxChars ? text : null
}

/** The request as it may be sent: a known provider, a model and a key within the limits. */
export function validModelRequest(request: AccountAiModelRequest): AccountAiModelRequest | null {
  const modelId = boundedText(request.modelId, ACCOUNT_AI_LIMITS.modelIdChars)
  const apiKey = boundedText(request.apiKey, ACCOUNT_AI_LIMITS.apiKeyChars)
  if (!isAccountAiProviderId(request.provider) || !modelId || !apiKey) return null
  return { provider: request.provider, modelId, apiKey }
}

/** A chat turn may be sent when it has a message and fits the front's limit. */
export function validChatTurn({ message, system }: AccountAiChatTurn): boolean {
  if (typeof message !== 'string' || !message.trim()) return false
  if (system !== null && typeof system !== 'string') return false
  return message.length + (system?.length ?? 0) <= ACCOUNT_AI_LIMITS.chatChars
}

/** The model in a front answer (`{ model }`), or null when there is none or it is not one. */
export function parseAccountAiModel(body: unknown): AccountAiModel | null {
  const model = (body as { model?: Partial<AccountAiModel> | null } | null)?.model
  if (!model || !isAccountAiProviderId(model.provider) || typeof model.modelId !== 'string') return null
  return { provider: model.provider, modelId: model.modelId, keyHint: String(model.keyHint ?? '') }
}
