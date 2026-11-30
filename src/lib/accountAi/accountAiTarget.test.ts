import { describe, expect, it } from 'vitest'
import { resolveAiTarget } from '../aiTargets'
import type { Settings } from '../../types'
import { accountAiProvider, isAccountAiProvider, withAccountAiModel, withoutAccountAiModel } from './accountAiTarget'

const MODEL = { provider: 'gemini' as const, modelId: 'gemini-2.5-flash', keyHint: 'wxyz' }
const DESKTOP_PROVIDER = { ...accountAiProvider(null), id: 'local', api_key_storage: 'local_file' as const }
const SETTINGS = { default_ai_target: 'agent:codex', ai_model_providers: [DESKTOP_PROVIDER] } as Settings

describe('the account model as the web AI target', () => {
  it('leaves desktop settings alone', () => {
    expect(withAccountAiModel(SETTINGS, { status: 'off', model: null })).toBe(SETTINGS)
  })

  it('makes the account model the only provider and the default target on the web', () => {
    const settings = withAccountAiModel(SETTINGS, { status: 'available', model: MODEL })
    const target = resolveAiTarget(settings)

    expect(settings.ai_model_providers).toHaveLength(1)
    expect(target).toMatchObject({ kind: 'api_model', label: 'Gemini · gemini-2.5-flash' })
    expect(target.kind === 'api_model' && isAccountAiProvider(target.provider)).toBe(true)
  })

  it('still has a target before a model is saved, so a question fails with a clear error', () => {
    const target = resolveAiTarget(withAccountAiModel({} as Settings, { status: 'unknown', model: null }))
    expect(target).toMatchObject({ kind: 'api_model', label: 'Tolaria · AI' })
  })

  it('never saves the account model, and keeps the AI fields it replaced as they were stored', () => {
    const overlaid = withAccountAiModel(SETTINGS, { status: 'available', model: MODEL })
    const saved = withoutAccountAiModel({ ...overlaid, theme_mode: 'dark' }, SETTINGS)

    expect(saved).toEqual({ ...SETTINGS, theme_mode: 'dark' })
    expect(withoutAccountAiModel(overlaid, {} as Settings)).toMatchObject({ ai_model_providers: null, default_ai_target: null })
    expect(withoutAccountAiModel(SETTINGS, {} as Settings)).toBe(SETTINGS)
  })
})
