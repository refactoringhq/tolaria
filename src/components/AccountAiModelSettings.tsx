import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  ACCOUNT_AI_PROVIDERS,
  AccountAiError,
  type AccountAiModel,
  type AccountAiProvider,
} from '../lib/accountAi/accountAiApi'
import { getAccountAi, refreshAccountAi, removeAccountAi, saveAccountAi, subscribeAccountAi, type AccountAiState } from '../lib/accountAi/accountAiStore'
import { aiModelProviderCatalogEntry } from '../lib/aiTargets'
import type { TranslationKey } from '../lib/i18n'
import { trackAccountAiKeyRemoved, trackAccountAiKeySaved } from '../lib/accountAi/accountAiAnalytics'
import type { Translate } from './settingsPanelModel'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'

/**
 * Tolaria Web's AI settings (TOL-423): the provider, model and key the hosted front uses for
 * this account. The key field is cleared as soon as it is saved; the page only ever learns the
 * key's last characters back.
 */

interface Draft {
  provider: AccountAiProvider
  modelId: string
  apiKey: string
}

type Feedback = { tone: 'success' | 'error'; key: TranslationKey } | null

const INPUT_CLASS = 'border-border bg-background text-foreground placeholder:text-text-tertiary shadow-xs'

const SAVE_ERRORS = new Map<string, TranslationKey>([
  ['invalid_key', 'ai.accountModel.error.invalidKey'],
  ['invalid_request', 'ai.accountModel.error.invalidRequest'],
  ['rate_limited', 'ai.accountModel.error.rateLimited'],
  ['unavailable', 'ai.accountModel.error.unavailable'],
])

function errorKey(error: unknown): TranslationKey {
  const code = error instanceof AccountAiError ? error.code : 'failed'
  return SAVE_ERRORS.get(code) ?? 'ai.accountModel.error.failed'
}

function defaultModelId(provider: AccountAiProvider): string {
  return aiModelProviderCatalogEntry(provider).default_model_id
}

function initialDraft(model: AccountAiModel | null): Draft {
  return { provider: model?.provider ?? 'anthropic', modelId: model?.modelId ?? '', apiKey: '' }
}

function providerName(provider: AccountAiProvider, t: Translate): string {
  return t(aiModelProviderCatalogEntry(provider).label_key)
}

function statusText(account: AccountAiState, t: Translate): string {
  if (account.status === 'unavailable') return t('settings.accountAi.unavailable')
  if (account.status === 'unknown') return t('settings.accountAi.checking')
  if (!account.model) return t('settings.accountAi.none')
  return t('settings.accountAi.saved', {
    provider: providerName(account.model.provider, t),
    model: account.model.modelId,
    hint: account.model.keyHint,
  })
}

function useAccountAiForm() {
  const account = useSyncExternalStore(subscribeAccountAi, getAccountAi)
  const [draft, setDraft] = useState<Draft>(() => initialDraft(account.model))
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)

  // Opening the form reads the account again, so a failed or stale first read never sticks.
  useEffect(() => {
    void refreshAccountAi()
  }, [])
  // Until the user edits the form, it shows the account's provider and model as they load.
  const [edited, setEdited] = useState(false)
  useEffect(() => {
    if (!edited) setDraft(initialDraft(account.model))
  }, [account.model, edited])

  const update = (patch: Partial<Draft>) => {
    setFeedback(null)
    setEdited(true)
    setDraft((current) => ({ ...current, ...patch }))
  }
  const run = async (action: () => Promise<void>, success: TranslationKey) => {
    setBusy(true)
    setFeedback(null)
    try {
      await action()
      setFeedback({ tone: 'success', key: success })
    } catch (error) {
      setFeedback({ tone: 'error', key: errorKey(error) })
    } finally {
      setBusy(false)
    }
  }
  const save = () => run(async () => {
    const modelId = draft.modelId.trim() || defaultModelId(draft.provider)
    const model = await saveAccountAi({ provider: draft.provider, modelId, apiKey: draft.apiKey.trim() })
    setDraft(initialDraft(model))
    setEdited(false)
    trackAccountAiKeySaved(model.provider)
  }, 'settings.accountAi.savedFeedback')
  const remove = () => run(async () => {
    await removeAccountAi()
    trackAccountAiKeyRemoved()
  }, 'settings.accountAi.removedFeedback')

  const canSave = !busy && account.status !== 'unavailable' && draft.apiKey.trim().length > 0
  return { account, draft, busy, feedback, canSave, update, save, remove }
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <label htmlFor={id} className="space-y-1.5 text-xs font-medium text-foreground">
      <span>{label}</span>
      {children(id)}
    </label>
  )
}

function ProviderSelect({ t, value, onChange }: { t: Translate; value: AccountAiProvider; onChange: (value: AccountAiProvider) => void }) {
  return (
    <Field label={t('settings.aiProviders.kind')}>
      {(id) => (
        <Select value={value} onValueChange={(next) => onChange(next as AccountAiProvider)}>
          <SelectTrigger id={id} className={`h-9 ${INPUT_CLASS}`} data-testid="account-ai-provider">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ACCOUNT_AI_PROVIDERS.map((provider) => (
              <SelectItem key={provider} value={provider}>{providerName(provider, t)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
}

function FeedbackLine({ t, feedback }: { t: Translate; feedback: Feedback }) {
  if (!feedback) return null
  const color = feedback.tone === 'success' ? 'text-[var(--feedback-success-text)]' : 'text-[var(--accent-red)]'
  return <div className={`text-xs ${color}`} role="status" data-testid="account-ai-feedback">{t(feedback.key)}</div>
}

export function AccountAiModelSettings({ t }: { t: Translate }) {
  const { account, draft, busy, feedback, canSave, update, save, remove } = useAccountAiForm()

  return (
    <div className="rounded-md border border-border bg-card p-3" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="account-ai-settings">
      <div>
        <div className="text-sm font-medium text-foreground">{t('settings.accountAi.title')}</div>
        <div className="mt-1 text-xs leading-5 text-muted-foreground">{t('settings.accountAi.description')}</div>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-sm">
        <div className="min-w-0 truncate text-foreground" data-testid="account-ai-status">{statusText(account, t)}</div>
        {account.model ? (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void remove()}>
            {t('common.remove')}
          </Button>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <ProviderSelect t={t} value={draft.provider} onChange={(provider) => update({ provider })} />
        <Field label={t('settings.aiProviders.model')}>
          {(id) => (
            <Input id={id} value={draft.modelId} placeholder={defaultModelId(draft.provider)} onChange={(event) => update({ modelId: event.target.value })} className={INPUT_CLASS} />
          )}
        </Field>
        <div className="col-span-2">
          <Field label={t('settings.aiProviders.key')}>
            {(id) => (
              <Input id={id} type="password" autoComplete="off" value={draft.apiKey} placeholder={t('settings.accountAi.keyPlaceholder')} onChange={(event) => update({ apiKey: event.target.value })} className={INPUT_CLASS} data-testid="account-ai-key" />
            )}
          </Field>
        </div>
      </div>
      <FeedbackLine t={t} feedback={feedback} />
      <div>
        <Button type="button" size="sm" disabled={!canSave} onClick={() => void save()} data-testid="account-ai-save">
          {busy ? t('settings.accountAi.saving') : account.model ? t('settings.accountAi.replace') : t('settings.accountAi.save')}
        </Button>
      </div>
    </div>
  )
}
