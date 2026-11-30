import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { accountAiProvider } from '../lib/accountAi/accountAiTarget'
import { configuredModelTargets, type AiTarget } from '../lib/aiTargets'
import type { AiConversation } from './aiWorkspaceConversations'
import { useGeneratedConversationTitle } from './useGeneratedConversationTitle'

const CONVERSATION: AiConversation = {
  archived: false,
  hasActivity: true,
  id: 'chat-1',
  modelId: null,
  targetId: 'model:x/y',
  title: 'AI Chat',
  usesDefaultTitle: true,
  usesDefaultTarget: true,
}

const ANSWERED = [{ id: 'm1', userMessage: 'When is the launch?', response: 'On 14 March.', actions: [] }]

function titleRequestFor(target: AiTarget) {
  const onTitleFromAnswer = vi.fn()
  renderHook(() => useGeneratedConversationTitle({
    aiAgentsStatus: {} as never,
    conversation: CONVERSATION,
    defaultAiAgentReady: true,
    messages: ANSWERED,
    onTitleFromAnswer,
    permissionMode: 'safe',
    readyFallbackTargetId: target.id,
    target,
    vaultPath: '/vault',
  }))
  return onTitleFromAnswer.mock.calls[0][0]
}

describe('useGeneratedConversationTitle', () => {
  it('lets a desktop model target title the chat with a model call', () => {
    const [target] = configuredModelTargets([{ ...accountAiProvider(null), api_key_storage: 'local_file' }])
    expect(titleRequestFor(target)).toMatchObject({ prompt: 'When is the launch?', targetReady: true })
  })

  it('titles a Tolaria Web chat from its prompt, without a paid call on the user\'s key (TOL-423)', () => {
    const [target] = configuredModelTargets([accountAiProvider(null)])
    expect(titleRequestFor(target)).toMatchObject({ prompt: 'When is the launch?', targetReady: false })
  })
})
