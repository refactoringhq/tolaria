import type { Dispatch, SetStateAction } from 'react'
import type { AiAction } from '../components/AiMessage'
import { buildAgentSystemPrompt } from '../utils/ai-agent'
import { buildAccountAiSystemPrompt, isAccountAiTarget } from './accountAi/accountAiPrompt'
import {
  MAX_HISTORY_TOKENS,
  formatMessageWithHistory,
  nextMessageId,
  trimHistory,
  type ChatMessage,
} from '../utils/ai-chat'
import { formatPromptWithReferences, type NoteReference } from '../utils/ai-context'
import type { AiAgentId } from './aiAgents'
import { getAiAgentDefinition } from './aiAgents'
import type { AiAgentPermissionMode } from './aiAgentPermissionMode'
import type { AiTarget } from './aiTargets'
import type { AppLocale } from './i18n'

export interface AiAgentMessage {
  userMessage: string
  references?: NoteReference[]
  localMarker?: string
  reasoning?: string
  reasoningDone?: boolean
  actions: AiAction[]
  response?: string
  isStreaming?: boolean
  id?: string
}

export type AgentStatus = 'idle' | 'thinking' | 'tool-executing' | 'done' | 'error'

export interface AgentExecutionContext {
  agent: AiAgentId
  model?: string
  target?: AiTarget
  locale?: AppLocale
  ready: boolean
  vaultPath: string
  vaultPaths?: string[]
  agentDocsPath?: string
  permissionMode: AiAgentPermissionMode
  systemPromptOverride?: string
}

export interface PendingUserPrompt {
  text: string
  references?: NoteReference[]
}

function toChatHistory(messages: AiAgentMessage[]): ChatMessage[] {
  return messages.filter((message) => !message.localMarker).flatMap((message) => {
    const history: ChatMessage[] = [{ role: 'user', content: message.userMessage, id: message.id ?? '' }]
    if (message.response) {
      history.push({ role: 'assistant', content: message.response, id: `${message.id}-resp` })
    }
    return history
  })
}

export function appendLocalMarker(
  setMessages: Dispatch<SetStateAction<AiAgentMessage[]>>,
  text: string,
): void {
  setMessages((current) => [
    ...current,
    {
      userMessage: '',
      localMarker: text,
      actions: [],
      id: nextMessageId(),
    },
  ])
}

export function createMissingAgentResponse(agent: AiAgentId): string {
  const definition = getAiAgentDefinition(agent)
  return `${definition.label} is not available on this machine. Install it or switch the default AI agent in Settings.`
}

/** Adds the user's prompt as a new message, with what is known of its answer so far. */
function appendPromptMessage(
  setMessages: Dispatch<SetStateAction<AiAgentMessage[]>>,
  prompt: PendingUserPrompt,
  answer: Pick<AiAgentMessage, 'response' | 'isStreaming'>,
): string {
  const id = nextMessageId()
  setMessages((current) => [
    ...current,
    { userMessage: prompt.text, references: prompt.references, actions: [], ...answer, id },
  ])
  return id
}

export function appendLocalResponse(
  setMessages: Dispatch<SetStateAction<AiAgentMessage[]>>,
  prompt: PendingUserPrompt,
  response: string,
): void {
  appendPromptMessage(setMessages, prompt, { response })
}

export function appendStreamingMessage(
  setMessages: Dispatch<SetStateAction<AiAgentMessage[]>>,
  prompt: PendingUserPrompt,
): string {
  return appendPromptMessage(setMessages, prompt, { isStreaming: true })
}

function buildSystemPromptFor(context: AgentExecutionContext): string {
  if (isAccountAiTarget(context.target)) return buildAccountAiSystemPrompt(context.systemPromptOverride)
  return buildAgentSystemPrompt({
    agent: context.agent,
    agentDocsPath: context.agentDocsPath,
    permissionMode: context.permissionMode,
    vaultPaths: context.vaultPaths,
    vaultContext: context.systemPromptOverride,
  })
}

export function buildFormattedMessage(
  context: AgentExecutionContext,
  messages: AiAgentMessage[],
  prompt: PendingUserPrompt,
): { formattedMessage: string; systemPrompt: string } {
  const systemPrompt = buildSystemPromptFor(context)
  const chatHistory = toChatHistory(messages.filter((message) => !message.isStreaming))
  const trimmedHistory = trimHistory(chatHistory, MAX_HISTORY_TOKENS)
  const promptText = formatPromptWithReferences(prompt.text, prompt.references)

  return {
    formattedMessage: formatMessageWithHistory(trimmedHistory, promptText),
    systemPrompt,
  }
}
