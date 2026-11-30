import { trackEvent } from '../telemetry'
import type { AccountAiErrorCode, AccountAiProvider } from './accountAiApi'

/** Adoption of Tolaria Web's AI chat (TOL-423): no key, model reply or note content is sent. */
export function trackAccountAiKeySaved(provider: AccountAiProvider): void {
  trackEvent('account_ai_key_saved', { provider })
}

export function trackAccountAiKeyRemoved(): void {
  trackEvent('account_ai_key_removed')
}

/** How a chat turn with the account's model ended: `done`, or the error the user saw. */
export function trackAccountAiChatFinished(outcome: 'done' | AccountAiErrorCode): void {
  trackEvent('account_ai_chat_finished', { outcome })
}
