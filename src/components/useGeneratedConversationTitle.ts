import { useEffect, useRef } from 'react'
import type { AiAgentMessage } from '../hooks/useCliAiAgent'
import type { AiAgentPermissionMode } from '../lib/aiAgentPermissionMode'
import type { AiAgentsStatus } from '../lib/aiAgents'
import { isAccountAiTarget } from '../lib/accountAi/accountAiPrompt'
import { type AiTarget, resolveAiTargetReadiness } from '../lib/aiTargets'
import type { GenerateAiConversationTitleRequest } from '../utils/aiConversationTitle'
import type { AiConversation } from './aiWorkspaceConversations'

/**
 * Whether the title may come from a model call. Tolaria Web's model runs on the user's own key
 * (TOL-423), so its chats are titled from the prompt instead of a second paid call.
 */
function titleTargetReady(target: AiTarget, ready: boolean): boolean {
  return ready && !isAccountAiTarget(target)
}

function firstCompletedAssistantMessage(messages: AiAgentMessage[]): AiAgentMessage | undefined {
  return messages.find(
    (message) =>
      !message.localMarker && !message.isStreaming && !!message.userMessage.trim() && !!message.response?.trim(),
  )
}

export function useGeneratedConversationTitle(options: {
  aiAgentsStatus: AiAgentsStatus
  conversation: AiConversation
  defaultAiAgentReady: boolean
  messages: AiAgentMessage[]
  onTitleFromAnswer: (request: GenerateAiConversationTitleRequest & { id: string }) => void
  permissionMode: AiAgentPermissionMode
  readyFallbackTargetId: string
  target: AiTarget
  vaultPath: string
  vaultPaths?: string[]
}) {
  const {
    aiAgentsStatus,
    conversation,
    defaultAiAgentReady,
    messages,
    onTitleFromAnswer,
    permissionMode,
    readyFallbackTargetId,
    target,
    vaultPath,
    vaultPaths,
  } = options
  const requestedTitleKeysRef = useRef(new Set<string>())

  useEffect(() => {
    if (!conversation.usesDefaultTitle) return

    const firstMessage = firstCompletedAssistantMessage(messages)
    if (!firstMessage) return
    const prompt = firstMessage.userMessage.trim()
    const assistantResponse = firstMessage.response?.trim()
    if (!prompt || !assistantResponse) return

    const titleKey = `${conversation.id}:${firstMessage.id ?? prompt}`
    if (requestedTitleKeysRef.current.has(titleKey)) return
    requestedTitleKeysRef.current.add(titleKey)

    onTitleFromAnswer({
      assistantResponse,
      id: conversation.id,
      permissionMode,
      prompt,
      target,
      targetReady: titleTargetReady(target, resolveAiTargetReadiness(target, aiAgentsStatus, {
        readyFallbackTargetId,
        readyFallbackTargetReady: defaultAiAgentReady,
      }).ready),
      vaultPath,
      vaultPaths,
    })
  }, [
    aiAgentsStatus,
    conversation.id,
    conversation.usesDefaultTitle,
    defaultAiAgentReady,
    messages,
    onTitleFromAnswer,
    permissionMode,
    readyFallbackTargetId,
    target,
    vaultPath,
    vaultPaths,
  ])
}
