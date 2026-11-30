import {
  aiModelProviderCatalogEntry,
  DEFAULT_MODEL_CAPABILITIES,
  modelTargetId,
  type AiModelProvider,
} from '../aiTargets'
import type { Settings } from '../../types'
import type { AccountAiModel } from './accountAiApi'
import type { AccountAiState } from './accountAiStore'

/**
 * On Tolaria Web the AI target is always the account's model (TOL-423): coding agents, local
 * models and desktop API keys do not exist there. It is laid over the settings the shell reads
 * and never saved into them, so the key's owner stays the hosted front.
 */
export const ACCOUNT_AI_PROVIDER_ID = 'account'
/** The target shown before a model is saved: sending through it fails with "no key". */
const UNSET_MODEL_ID = 'ai'
const UNSET_MODEL_NAME = 'AI'
const UNSET_PROVIDER_NAME = 'Tolaria'

export function accountAiProvider(model: AccountAiModel | null): AiModelProvider {
  return {
    id: ACCOUNT_AI_PROVIDER_ID,
    name: model ? aiModelProviderCatalogEntry(model.provider).name : UNSET_PROVIDER_NAME,
    kind: model?.provider ?? 'anthropic',
    base_url: null,
    api_key_storage: 'account',
    api_key_env_var: null,
    headers: null,
    models: [{
      id: model?.modelId || UNSET_MODEL_ID,
      display_name: model ? null : UNSET_MODEL_NAME,
      context_window: null,
      max_output_tokens: null,
      capabilities: { ...DEFAULT_MODEL_CAPABILITIES, streaming: true },
    }],
  }
}

export function isAccountAiProvider(provider: Pick<AiModelProvider, 'api_key_storage'>): boolean {
  return provider.api_key_storage === 'account'
}

/** The settings with the account's model as the only provider and the default target. */
export function withAccountAiModel(settings: Settings, account: AccountAiState): Settings {
  if (account.status === 'off') return settings
  const provider = accountAiProvider(account.model)
  return {
    ...settings,
    ai_model_providers: [provider],
    default_ai_target: modelTargetId(provider.id, provider.models[0].id),
  }
}

/**
 * The settings as they are saved: the AI fields the overlay replaced keep their stored values
 * (`stored`, the settings as read), so the account's model never ends up in them or erases them.
 */
export function withoutAccountAiModel(settings: Settings, stored: Settings): Settings {
  if (!settings.ai_model_providers?.some(isAccountAiProvider)) return settings
  return {
    ...settings,
    ai_model_providers: stored.ai_model_providers ?? null,
    default_ai_target: stored.default_ai_target ?? null,
  }
}
