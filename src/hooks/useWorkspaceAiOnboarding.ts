import { accountAiActive } from '../lib/accountAi/accountAiStore'
import { isAiAgentInstalled } from '../lib/aiAgents'
import { useAiAgentsOnboarding } from './useAiAgentsOnboarding'
import { useAiAgentsStatus } from './useAiAgentsStatus'

interface WorkspaceAiOnboardingOptions {
  enabled: boolean
  vaultReady: boolean
  secondaryWindow: boolean
}

export function useWorkspaceAiOnboarding({ enabled, vaultReady, secondaryWindow }: WorkspaceAiOnboardingOptions) {
  const aiAgentsStatus = useAiAgentsStatus({ enabled })
  // Tolaria Web has no coding agents to install (TOL-423), so it never offers them.
  const aiAgentsOnboarding = useAiAgentsOnboarding(enabled && vaultReady && !secondaryWindow && !accountAiActive())
  const modelSelectorAvailable = isAiAgentInstalled(aiAgentsStatus, 'claude_code') || isAiAgentInstalled(aiAgentsStatus, 'codex')
  return { aiAgentsStatus, aiAgentsOnboarding, modelSelectorAvailable }
}
