import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAiAgentModelCatalog } from '../hooks/useAiAgentModelCatalog'
import type { AgentStatus } from '../hooks/useCliAiAgent'
import { type AiAgentModelCatalog, preferredAgentModel } from '../lib/aiAgentModels'
import { type AiAgentId, type AiAgentReadiness, type AiAgentsStatus, DEFAULT_AI_AGENT } from '../lib/aiAgents'
import type { AiModelProvider, AiTarget } from '../lib/aiTargets'
import { cloneAiWorkspaceSessionUntilMessage } from '../lib/aiWorkspaceSessionStore'
import type { AppLocale } from '../lib/i18n'
import { trackAiWorkspaceChatTitled, trackAiWorkspaceSidebarToggled } from '../lib/productAnalytics'
import type { VaultAiGuidanceStatus } from '../lib/vaultAiGuidance'
import type { AiWorkspaceConversationSetting, VaultEntry } from '../types'
import type { NoteListItem } from '../utils/ai-context'
import type { GenerateAiConversationTitleRequest } from '../utils/aiConversationTitle'
import { NEW_AI_CHAT_EVENT } from '../utils/aiPromptBridge'
import {
  type AiConversation,
  activeConversationForState,
  canArchiveConversation,
  firstTarget,
  flatTargets,
  resolveTarget,
  useConversations,
} from './aiWorkspaceConversations'
import type { AiWorkspaceMode } from './aiWorkspaceSizing'
import { type AiWorkspaceTargetGroups, buildAiWorkspaceTargetGroups } from './aiWorkspaceTargetGroups'

export interface AiWorkspaceProps {
  activeEntry?: VaultEntry | null
  activeNoteContent?: string | null
  aiAgentsStatus: AiAgentsStatus
  aiModelProviders?: AiModelProvider[]
  conversationSettings?: AiWorkspaceConversationSetting[] | null
  conversationSettingsReady?: boolean
  defaultAiAgent?: AiAgentId
  defaultAiAgentReadiness?: AiAgentReadiness
  defaultAiAgentReady?: boolean
  defaultAiTarget?: AiTarget
  entries?: VaultEntry[]
  initialActiveConversationId?: string
  locale?: AppLocale
  mode?: 'docked' | 'side' | 'window'
  noteList?: NoteListItem[]
  noteListFilter?: { type: string | null; query: string }
  onActiveConversationChange?: (id: string) => void
  onActiveTargetChange?: (target: AiTarget) => void
  onClose: () => void
  onConversationSettingsChange?: (conversations: AiWorkspaceConversationSetting[]) => void
  onDock?: () => void
  onFileCreated?: (relativePath: string) => void
  onFileModified?: (relativePath: string) => void
  onOpenAiSettings?: () => void
  onOpenNote?: (path: string) => void
  onPopOut?: (context?: { activeConversationId?: string }) => void
  onRestoreVaultAiGuidance?: () => void
  onUnsupportedAiPaste?: (message: string) => void
  onVaultChanged?: () => void
  open: boolean
  openTabs?: VaultEntry[]
  vaultAiAccessOff?: boolean
  vaultAiGuidanceStatus?: VaultAiGuidanceStatus
  vaultPath: string
  vaultPaths?: string[]
}

export type ResolvedAiWorkspaceProps = AiWorkspaceProps & {
  defaultAiAgent: AiAgentId
  defaultAiAgentReady: boolean
  entries: VaultEntry[]
  locale: AppLocale
  mode: AiWorkspaceMode
}

export interface AiWorkspaceModel {
  activeConversation: AiConversation | undefined
  activeId: string
  addDefaultConversation: () => void
  archiveConversationSafely: (id: string) => void
  canArchiveConversation: (conversation: AiConversation) => boolean
  closeConversationSafely: (id: string) => void
  conversations: AiConversation[]
  fallbackTarget: AiTarget
  forkConversationUntilMessage: (sourceId: string, messageId: string) => void
  groups: AiWorkspaceTargetGroups
  modelCatalog: AiAgentModelCatalog
  modelCatalogReady: boolean
  handleStatusChange: (id: string, status: AgentStatus) => void
  renameConversation: (id: string, title: string) => void
  reorderConversation: (activeId: string, overId: string) => void
  restoreConversation: (id: string) => void
  sidebarCollapsed: boolean
  setActiveId: (id: string) => void
  setConversationTarget: (id: string, targetId: string) => void
  setConversationModel: (id: string, modelId: string | null) => void
  setShowArchived: (show: boolean) => void
  showArchived: boolean
  statuses: Record<string, AgentStatus>
  markConversationActivity: (id: string) => void
  titleConversationFromAnswer: (request: GenerateAiConversationTitleRequest & { id: string }) => void
  toggleSidebarCollapsed: () => void
  updateDefaultConversationTargets: (targetId: string) => void
}

export function resolveAiWorkspaceProps(props: AiWorkspaceProps): ResolvedAiWorkspaceProps {
  return {
    ...props,
    defaultAiAgent: props.defaultAiAgent ?? DEFAULT_AI_AGENT,
    defaultAiAgentReady: props.defaultAiAgentReady ?? true,
    entries: props.entries ?? [],
    locale: props.locale ?? 'en',
    mode: props.mode ?? 'docked',
  }
}

function useActiveConversationSync(
  activeConversation: AiConversation | undefined,
  activeId: string,
  setActiveId: (id: string) => void,
) {
  useEffect(() => {
    if (activeConversation && activeConversation.id !== activeId) setActiveId(activeConversation.id)
  }, [activeConversation, activeId, setActiveId])
}

function useArchiveConversationSafely({
  addConversation,
  archiveConversation,
  conversations,
  fallbackTarget,
}: {
  addConversation: (target: AiTarget) => void
  archiveConversation: (id: string) => void
  conversations: AiConversation[]
  fallbackTarget: AiTarget
}) {
  return useCallback(
    (id: string) => {
    const conversation = conversations.find((candidate) => candidate.id === id)
    if (!conversation || !canArchiveConversation(conversation)) return

    const activeCount = conversations.filter((conversation) => !conversation.archived).length
    archiveConversation(id)
    if (activeCount <= 1) addConversation(fallbackTarget)
    },
    [addConversation, archiveConversation, conversations, fallbackTarget],
  )
}

function useTrackedConversationActions({
  conversations,
  renameConversation,
  titleConversationFromAnswer,
}: {
  conversations: AiConversation[]
  renameConversation: (id: string, title: string) => void
  titleConversationFromAnswer: (request: GenerateAiConversationTitleRequest & { id: string }) => void
}) {
  const trackedRenameConversation = useCallback(
    (id: string, title: string) => {
    if (!title.trim()) return
    renameConversation(id, title)
    trackAiWorkspaceChatTitled('manual')
    },
    [renameConversation],
  )
  const trackedTitleConversationFromAnswer = useCallback(
    (request: GenerateAiConversationTitleRequest & { id: string }) => {
    const conversation = conversations.find((candidate) => candidate.id === request.id)
    titleConversationFromAnswer(request)
    if (conversation?.usesDefaultTitle) trackAiWorkspaceChatTitled('generated')
    },
    [conversations, titleConversationFromAnswer],
  )

  return { trackedRenameConversation, trackedTitleConversationFromAnswer }
}

function useAiWorkspaceNewChatEvent(open: boolean, addDefaultConversation: () => void) {
  useEffect(() => {
    if (!open) return
    const handleNewChat = () => addDefaultConversation()
    window.addEventListener(NEW_AI_CHAT_EVENT, handleNewChat)
    return () => window.removeEventListener(NEW_AI_CHAT_EVENT, handleNewChat)
  }, [addDefaultConversation, open])
}

export function useActiveTargetChange({
  fallbackTarget,
  groups,
  onActiveTargetChange,
  open,
  conversation,
}: {
  fallbackTarget: AiTarget
  groups: AiWorkspaceTargetGroups
  onActiveTargetChange?: (target: AiTarget) => void
  open: boolean
  conversation: AiConversation | undefined
}) {
  const activeTarget = useMemo(
    () => (conversation ? resolveTarget(conversation, groups, fallbackTarget) : undefined),
    [conversation, fallbackTarget, groups],
  )
  const notifiedTargetIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!open || !activeTarget) {
      notifiedTargetIdRef.current = null
      return
    }
    if (notifiedTargetIdRef.current === activeTarget.id) return

    notifiedTargetIdRef.current = activeTarget.id
    onActiveTargetChange?.(activeTarget)
  }, [activeTarget, onActiveTargetChange, open])
}

function useAiWorkspaceTargets(workspace: ResolvedAiWorkspaceProps) {
  const groups = useMemo(
    () => buildAiWorkspaceTargetGroups(workspace.aiAgentsStatus, workspace.aiModelProviders),
    [workspace.aiAgentsStatus, workspace.aiModelProviders],
  )
  const fallbackTarget = useMemo(
    () => firstTarget(groups, workspace.defaultAiTarget, workspace.defaultAiAgent),
    [groups, workspace.defaultAiAgent, workspace.defaultAiTarget],
  )
  const { catalog: modelCatalog, ready: modelCatalogReady } = useAiAgentModelCatalog(workspace.open)
  const fallbackModelId = fallbackTarget.kind === 'agent' ? preferredAgentModel(fallbackTarget.agent) : null
  return { fallbackModelId, fallbackTarget, groups, modelCatalog, modelCatalogReady }
}

type AiWorkspaceTargets = ReturnType<typeof useAiWorkspaceTargets>
type ConversationsState = ReturnType<typeof useConversations>

function useConversationStatuses() {
  const [statuses, setStatuses] = useState<Record<string, AgentStatus>>({})
  const handleStatusChange = useCallback((id: string, status: AgentStatus) => {
    setStatuses((current) => (Reflect.get(current, id) === status ? current : { ...current, [id]: status }))
  }, [])
  return { handleStatusChange, statuses }
}

function useSidebarCollapsedToggle(mode: AiWorkspaceMode) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((current) => {
      const next = !current
      trackAiWorkspaceSidebarToggled(next, mode)
      return next
    })
  }, [mode])
  return { sidebarCollapsed, toggleSidebarCollapsed }
}

function useConversationTargetActions(targets: AiWorkspaceTargets, state: ConversationsState) {
  const { fallbackModelId, fallbackTarget, groups } = targets
  const { addConversation, forkConversation, setConversationModel, setConversationTarget } = state
  const addDefaultConversation = useCallback(() => {
    addConversation(fallbackTarget, fallbackModelId)
  }, [addConversation, fallbackModelId, fallbackTarget])
  const selectConversationTarget = useCallback(
    (id: string, targetId: string) => {
      const nextTarget = flatTargets(groups).find((target) => target.id === targetId)
      if (!nextTarget) return
      setConversationTarget(id, targetId)
      setConversationModel(id, nextTarget.kind === 'agent' ? preferredAgentModel(nextTarget.agent) : null)
    },
    [groups, setConversationModel, setConversationTarget],
  )
  const forkConversationUntilMessage = useCallback(
    (sourceId: string, messageId: string) => {
      const targetId = forkConversation(sourceId)
      if (!targetId) return

      cloneAiWorkspaceSessionUntilMessage(sourceId, targetId, messageId)
    },
    [forkConversation],
  )
  return { addDefaultConversation, forkConversationUntilMessage, selectConversationTarget }
}

function useWorkspaceConversations(workspace: ResolvedAiWorkspaceProps, targets: AiWorkspaceTargets) {
  return useConversations({
    fallbackModelId: targets.fallbackModelId,
    fallbackTarget: targets.fallbackTarget,
    initialActiveConversationId: workspace.initialActiveConversationId,
    locale: workspace.locale,
    onSettingsChange: workspace.onConversationSettingsChange,
    settings: workspace.conversationSettings,
    settingsReady: workspace.conversationSettingsReady ?? true,
  })
}

export function useAiWorkspaceModel(workspace: ResolvedAiWorkspaceProps): AiWorkspaceModel {
  const targets = useAiWorkspaceTargets(workspace)
  const state = useWorkspaceConversations(workspace, targets)
  const { handleStatusChange, statuses } = useConversationStatuses()
  const { sidebarCollapsed, toggleSidebarCollapsed } = useSidebarCollapsedToggle(workspace.mode)
  const activeConversation = activeConversationForState(state.conversations, state.activeId, state.showArchived)
  const targetActions = useConversationTargetActions(targets, state)
  const archiveConversationSafely = useArchiveConversationSafely({
    addConversation: state.addConversation,
    archiveConversation: state.archiveConversation,
    conversations: state.conversations,
    fallbackTarget: targets.fallbackTarget,
  })
  useActiveConversationSync(activeConversation, state.activeId, state.setActiveId)
  const { trackedRenameConversation, trackedTitleConversationFromAnswer } = useTrackedConversationActions(state)
  const { updateDefaultConversationTargets } = state

  useAiWorkspaceNewChatEvent(workspace.open, targetActions.addDefaultConversation)
  useEffect(() => {
    updateDefaultConversationTargets(targets.fallbackTarget.id)
  }, [targets.fallbackTarget.id, updateDefaultConversationTargets])

  return {
    ...state,
    ...targets,
    ...targetActions,
    activeConversation,
    archiveConversationSafely,
    canArchiveConversation,
    closeConversationSafely: state.closeConversation,
    handleStatusChange,
    renameConversation: trackedRenameConversation,
    sidebarCollapsed,
    setConversationTarget: targetActions.selectConversationTarget,
    statuses,
    titleConversationFromAnswer: trackedTitleConversationFromAnswer,
    toggleSidebarCollapsed,
  }
}
