import { describe, expect, it } from 'vitest'
import { configuredModelTargets, agentTargets } from '../aiTargets'
import { accountAiProvider } from './accountAiTarget'
import { buildAccountAiSystemPrompt, isAccountAiTarget } from './accountAiPrompt'

describe('the account model prompt', () => {
  it('asks for answers from the notes with wikilinks and promises no tools', () => {
    const prompt = buildAccountAiSystemPrompt('Use MCP tools like get_note.\n\n## Context Snapshot\n{"activeNote":{}}')

    expect(prompt).toContain('[[Note Title]]')
    expect(prompt).toContain('You have no tools')
    expect(prompt).toContain('## Context Snapshot\n{"activeNote":{}}')
    expect(prompt).not.toContain('get_note')
  })

  it('keeps a context without a snapshot whole, and works without one', () => {
    expect(buildAccountAiSystemPrompt('plain context')).toContain('Vault context:\nplain context')
    expect(buildAccountAiSystemPrompt()).not.toContain('Vault context')
  })

  it('applies only to the account target', () => {
    const [account] = configuredModelTargets([accountAiProvider(null)])
    const [desktop] = configuredModelTargets([{ ...accountAiProvider(null), api_key_storage: 'local_file' }])
    expect(isAccountAiTarget(account)).toBe(true)
    expect(isAccountAiTarget(desktop)).toBe(false)
    expect(isAccountAiTarget(agentTargets()[0])).toBe(false)
    expect(isAccountAiTarget(undefined)).toBe(false)
  })
})
