import { type ReactNode, useEffect } from 'react'
import { resolveAgentModelSelection, useAiAgentModelActions } from '../hooks/useAiAgentModelSelection'
import type { AgentStatus } from '../hooks/useCliAiAgent'
import type { AiAgentModelCatalog } from '../lib/aiAgentModels'
import type { AiAgentReadiness, AiAgentsStatus } from '../lib/aiAgents'
import { type AiTarget, resolveAiTargetReadiness, targetAgent } from '../lib/aiTargets'
import { type AppLocale, translate } from '../lib/i18n'
import type { VaultAiGuidanceStatus } from '../lib/vaultAiGuidance'
import type { VaultEntry } from '../types'
import type { NoteListItem } from '../utils/ai-context'
import type { GenerateAiConversationTitleRequest } from '../utils/aiConversationTitle'
import { AiPanelView } from './AiPanel'
import { ConversationComposerControls } from './AiWorkspaceComposerControls'
import { GuidanceWarning, WorkspaceHeader } from './AiWorkspaceChrome'
import { type AiConversation, canArchiveConversation } from './aiWorkspaceConversations'
import type { AiWorkspaceMode } from './aiWorkspaceSizing'
import type { AiWorkspaceTargetGroups } from './aiWorkspaceTargetGroups'
import { useAiPanelController } from './useAiPanelController'
import { useGeneratedConversationTitle } from './useGeneratedConversationTitle'

export type ConversationSessionProps = {
  active: boolean
  activeEntry?: VaultEntry | null
  activeNoteContent?: string | null
  aiAgentsStatus: AiAgentsStatus
  conversation: AiConversation
  defaultAiAgentReady: boolean
  entries?: VaultEntry[]
  groups: AiWorkspaceTargetGroups
  locale: AppLocale
  mode: AiWorkspaceMode
  noteList?: NoteListItem[]
  noteListFilter?: { type: string | null; query: string }
  onArchive: () => void
  onClose: () => void
  onDock?: () => void
  onFileCreated?: (relativePath: string) => void
  onFileModified?: (relativePath: string) => void
  onForkMessage?: (messageId: string) => void
  onMessageHistoryScrollStateChange?: (scrolled: boolean) => void
  onOpenAiSettings?: () => void
  onOpenNote?: (path: string) => void
  onPopOut?: () => void
  onRestoreVaultAiGuidance?: () => void
  onSelectModel: (modelId: string | null) => void
  onSelectTarget: (targetId: string) => void
  onStatusChange: (id: string, status: AgentStatus) => void
  onPromptSubmitted: (id: string) => void
  onTitleFromAnswer: (request: GenerateAiConversationTitleRequest & { id: string }) => void
  onUnsupportedAiPaste?: (message: string) => void
  onVaultChanged?: () => void
  openTabs?: VaultEntry[]
  readyFallbackTargetId: string
  target: AiTarget
  modelCatalog: AiAgentModelCatalog
  modelCatalogReady: boolean
  vaultAiAccessOff?: boolean
  vaultAiGuidanceStatus?: VaultAiGuidanceStatus
  vaultPath: string
  vaultPaths?: string[]
}

interface ConversationSessionContext {
  activeEntry: VaultEntry | null
  activeNoteContent: string | null
  entries?: VaultEntry[]
  noteList?: NoteListItem[]
  noteListFilter?: { type: string | null; query: string }
  openTabs?: VaultEntry[]
}

function activeContextForSession({
  active,
  activeEntry,
  activeNoteContent,
  entries,
  noteList,
  noteListFilter,
  openTabs,
}: Pick<
  ConversationSessionProps,
  'active' | 'activeEntry' | 'activeNoteContent' | 'entries' | 'noteList' | 'noteListFilter' | 'openTabs'
>): ConversationSessionContext {
  if (!active) {
    return {
      activeEntry: null,
      activeNoteContent: null,
    }
  }

  return {
    activeEntry: activeEntry ?? null,
    activeNoteContent: activeNoteContent ?? null,
    entries,
    noteList,
    noteListFilter,
    openTabs,
  }
}

function ConversationWorkspaceHeader(
  options: Pick<
  ConversationSessionProps,
  'conversation' | 'locale' | 'mode' | 'onArchive' | 'onClose' | 'onDock' | 'onOpenAiSettings' | 'onPopOut'
  >,
) {
  const { conversation, locale, mode, onArchive, onClose, onDock, onOpenAiSettings, onPopOut } = options
  if (mode === 'side') return null

  return (
    <WorkspaceHeader
      archiveDisabled={!canArchiveConversation(conversation)}
      conversation={conversation}
      locale={locale}
      mode={mode}
      onArchive={onArchive}
      onClose={onClose}
      onDock={onDock}
      onOpenAiSettings={onOpenAiSettings}
      onPopOut={onPopOut}
    />
  )
}

interface ConversationSessionViewProps {
  active: boolean
  composerControls: ReactNode
  context: ConversationSessionContext
  controller: ReturnType<typeof useAiPanelController>
  conversation: AiConversation
  locale: AppLocale
  mode: AiWorkspaceMode
  onArchive: () => void
  onClose: () => void
  onDock?: () => void
  onForkMessage?: (messageId: string) => void
  onMessageHistoryScrollStateChange?: (scrolled: boolean) => void
  onOpenAiSettings?: () => void
  onOpenNote?: (path: string) => void
  onPopOut?: () => void
  onPromptSubmitted: (id: string) => void
  onRestoreVaultAiGuidance?: () => void
  onSelectTarget: (targetId: string) => void
  onUnsupportedAiPaste?: (message: string) => void
  target: AiTarget
  targetReadiness: { readiness: AiAgentReadiness; ready: boolean }
  vaultAiGuidanceStatus?: VaultAiGuidanceStatus
}

function ConversationSessionView(options: ConversationSessionViewProps) {
  const {
    active,
    conversation,
    locale,
    mode,
    onArchive,
    onClose,
    onDock,
    onOpenAiSettings,
    onPopOut,
    onRestoreVaultAiGuidance,
    vaultAiGuidanceStatus,
  } = options
  return (
    <div
      className={active ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}
      data-testid={`ai-workspace-session-${conversation.id}`}
    >
      <ConversationWorkspaceHeader
        conversation={conversation}
        locale={locale}
        mode={mode}
        onArchive={onArchive}
        onClose={onClose}
        onDock={onDock}
        onOpenAiSettings={onOpenAiSettings}
        onPopOut={onPopOut}
      />
      <GuidanceWarning locale={locale} onRestore={onRestoreVaultAiGuidance} status={vaultAiGuidanceStatus} />
      <ConversationSessionPanel options={options} />
    </div>
  )
}

function ConversationSessionPanel({ options }: { options: ConversationSessionViewProps }) {
  const {
    active,
    composerControls,
    context,
    controller,
    conversation,
    locale,
    mode,
    onClose,
    onForkMessage,
    onMessageHistoryScrollStateChange,
    onOpenNote,
    onPromptSubmitted,
    onSelectTarget,
    onUnsupportedAiPaste,
    target,
    targetReadiness,
  } = options

  return (
    <div className="flex min-h-0 flex-1">
      <AiPanelView
        controller={controller}
        defaultAiAgent={targetAgent(target)}
        defaultAiAgentReadiness={targetReadiness.readiness}
        defaultAiAgentReady={targetReadiness.ready}
        defaultAiTarget={target}
        entries={context.entries}
        activeEntry={context.activeEntry}
        composerControls={composerControls}
        interactive={active}
        locale={locale}
        onClose={onClose}
        onForkMessage={onForkMessage}
        onMessageHistoryScrollStateChange={active ? onMessageHistoryScrollStateChange : undefined}
        onOpenNote={onOpenNote}
        onSendPrompt={() => onPromptSubmitted(conversation.id)}
        onQueuedPromptTarget={onSelectTarget}
        onUnsupportedAiPaste={onUnsupportedAiPaste}
        showHeader={false}
        showLeftBorder={false}
        surface={mode === 'side' ? 'sidebar' : 'default'}
        targetId={target.id}
      />
    </div>
  )
}

function useConversationSessionRuntime(props: ConversationSessionProps) {
  const { conversation, locale, mode, target } = props
  const context = activeContextForSession(props)
  const targetReadiness = resolveAiTargetReadiness(target, props.aiAgentsStatus, {
    readyFallbackTargetId: props.readyFallbackTargetId,
    readyFallbackTargetReady: props.defaultAiAgentReady,
    vaultAiAccessOff: props.vaultAiAccessOff,
  })
  const modelSelection = resolveAgentModelSelection({
    agentId: target.kind === 'agent' ? target.agent : null,
    catalog: props.modelCatalog,
    defaultLabel: translate(locale, 'ai.workspace.modelDefault'),
    ready: props.modelCatalogReady,
    selectedModelId: conversation.modelId,
  })
  const controller = useAiPanelController({
    vaultPath: props.vaultPath,
    vaultPaths: props.vaultPaths,
    defaultAiAgent: targetAgent(target),
    defaultAiTarget: target,
    defaultAiAgentReady: targetReadiness.ready,
    defaultAiAgentReadiness: targetReadiness.readiness,
    ...context,
    locale,
    model: modelSelection.streamModelId,
    onOpenNote: props.onOpenNote,
    onFileCreated: props.onFileCreated,
    onFileModified: props.onFileModified,
    onVaultChanged: props.onVaultChanged,
    sessionId: conversation.id,
  })
  const running = controller.agent.status === 'thinking' || controller.agent.status === 'tool-executing'
  const handleModelChange = useAiAgentModelActions({
    addLocalMarker: controller.agent.addLocalMarker,
    disabled: running,
    fallbackMessage: translate(locale, 'ai.workspace.modelUnavailable'),
    onSelectModel: props.onSelectModel,
    selection: modelSelection,
    surface: mode,
  })

  return { context, controller, handleModelChange, modelSelection, running, targetReadiness }
}

type ConversationSessionRuntime = ReturnType<typeof useConversationSessionRuntime>

function useConversationSessionReporting(props: ConversationSessionProps, runtime: ConversationSessionRuntime) {
  const { conversation, onStatusChange } = props
  const { agent, permissionMode } = runtime.controller

  useEffect(() => {
    onStatusChange(conversation.id, agent.status)
  }, [conversation.id, agent.status, onStatusChange])
  useGeneratedConversationTitle({
    aiAgentsStatus: props.aiAgentsStatus,
    conversation,
    messages: agent.messages,
    onTitleFromAnswer: props.onTitleFromAnswer,
    permissionMode,
    readyFallbackTargetId: props.readyFallbackTargetId,
    target: props.target,
    defaultAiAgentReady: props.defaultAiAgentReady,
    vaultPath: props.vaultPath,
    vaultPaths: props.vaultPaths,
  })
}

function SessionComposerControls({
  props,
  runtime,
}: {
  props: ConversationSessionProps
  runtime: ConversationSessionRuntime
}) {
  return (
    <ConversationComposerControls
      catalog={props.modelCatalog}
      catalogReady={props.modelCatalogReady}
      disabled={runtime.running}
      groups={props.groups}
      locale={props.locale}
      onOpenAiSettings={props.onOpenAiSettings}
      onPermissionModeChange={runtime.controller.handlePermissionModeChange}
      onSelectModel={runtime.handleModelChange}
      onSelectTarget={props.onSelectTarget}
      permissionMode={runtime.controller.permissionMode}
      side={props.mode === 'window' ? 'bottom' : 'top'}
      target={props.target}
      modelOptions={runtime.modelSelection.options}
      selectedModelId={runtime.modelSelection.selectedId}
    />
  )
}

export function ConversationSession(props: ConversationSessionProps) {
  const runtime = useConversationSessionRuntime(props)
  useConversationSessionReporting(props, runtime)

  return (
    <ConversationSessionView
      active={props.active}
      composerControls={<SessionComposerControls props={props} runtime={runtime} />}
      context={runtime.context}
      controller={runtime.controller}
      conversation={props.conversation}
      locale={props.locale}
      mode={props.mode}
      onArchive={props.onArchive}
      onClose={props.onClose}
      onDock={props.onDock}
      onForkMessage={props.onForkMessage}
      onMessageHistoryScrollStateChange={props.onMessageHistoryScrollStateChange}
      onOpenAiSettings={props.onOpenAiSettings}
      onOpenNote={props.onOpenNote}
      onPopOut={props.onPopOut}
      onPromptSubmitted={props.onPromptSubmitted}
      onRestoreVaultAiGuidance={props.onRestoreVaultAiGuidance}
      onSelectTarget={props.onSelectTarget}
      onUnsupportedAiPaste={props.onUnsupportedAiPaste}
      target={props.target}
      targetReadiness={runtime.targetReadiness}
      vaultAiGuidanceStatus={props.vaultAiGuidanceStatus}
    />
  )
}
