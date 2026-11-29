import { describe, expect, it, vi } from 'vitest'
import type { Settings } from '../types'
import { createSettingsDraft, createSettingsDraftSetters } from './settingsPanelModel'

const settings = {
  auto_pull_interval_minutes: 10,
  theme_mode: 'dark',
  analytics_enabled: true,
} as Settings

describe('createSettingsDraftSetters', () => {
  it('creates one setter per draft field that updates that field', () => {
    const draft = createSettingsDraft(settings, false)
    const updateDraft = vi.fn()
    const setters = createSettingsDraftSetters(draft, updateDraft)

    expect(Object.keys(setters)).toHaveLength(Object.keys(draft).length)

    setters.setPullInterval(15)
    setters.setInitialH1AutoRename(false)
    setters.setAutoGitAiCommitMessagesEnabled(true)
    setters.setExplicitOrganization(true)

    expect(updateDraft.mock.calls).toEqual([
      ['pullInterval', 15],
      ['initialH1AutoRename', false],
      ['autoGitAiCommitMessagesEnabled', true],
      ['explicitOrganization', true],
    ])
  })
})
