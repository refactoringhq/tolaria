import { Copy } from '@phosphor-icons/react'
import {
  AI_AGENT_DEFINITIONS,
  getAiAgentAvailability,
  getAiAgentDefinition,
  type AiAgentId,
  type AiAgentsStatus,
} from '../lib/aiAgents'
import { accountAiActive } from '../lib/accountAi/accountAiStore'
import { agentTargetId, configuredModelTargets, resolveAiTarget, type AiModelProvider } from '../lib/aiTargets'
import type { PlatformCapabilities } from '../lib/platformCapabilities'
import type { Settings } from '../types'
import { AccountAiModelSettings } from './AccountAiModelSettings'
import { AiAgentIcon } from './AiAgentIcon'
import { AiProviderSettings } from './AiProviderSettings'
import { McpAllowedRootsSettings } from './McpAllowedRootsSettings'
import { SectionHeading, SelectControl, SettingsGroup, SettingsRow, SettingsSwitchRow } from './SettingsControls'
import type { SettingsBodyProps, Translate } from './settingsPanelModel'
import { Button } from './ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'

function buildDefaultAiTargetOptions(
  aiAgentsStatus: AiAgentsStatus,
  providers: AiModelProvider[],
  t: Translate,
): Array<{ value: string; label: string }> {
  const agentOptions = AI_AGENT_DEFINITIONS.map((definition) => {
    const status = getAiAgentAvailability(aiAgentsStatus, definition.id)
    const suffix =
      status.status === 'installed'
      ? ` (${t('settings.aiAgents.installed')}${status.version ? ` ${status.version}` : ''})`
      : ` (${t('settings.aiAgents.missing')})`
    return {
      value: agentTargetId(definition.id),
      label: `${t('settings.aiAgents.agentGroup')}: ${definition.label}${suffix}`,
    }
  })
  const modelOptions = configuredModelTargets(providers).map((target) => ({
    value: target.id,
    label: `${target.provider.kind === 'ollama' || target.provider.kind === 'lm_studio' ? t('settings.aiAgents.localGroup') : t('settings.aiAgents.apiGroup')}: ${target.label}`,
  }))
  return [...agentOptions, ...modelOptions]
}

type AiAgentSettingsSectionProps = Pick<
  SettingsBodyProps,
  | 't'
  | 'aiFeaturesEnabled'
  | 'setAiFeaturesEnabled'
  | 'aiAgentsStatus'
  | 'defaultAiAgent'
  | 'setDefaultAiAgent'
  | 'defaultAiTarget'
  | 'setDefaultAiTarget'
  | 'aiModelProviders'
  | 'setAiModelProviders'
  | 'onCopyMcpConfig'
  | 'platformCapabilities'
  | 'mcpAllowedRoots'
  | 'setMcpAllowedRoots'
>

function DefaultAiTargetRow({
  t,
  aiAgentsStatus,
  defaultAiAgent,
  setDefaultAiAgent,
  defaultAiTarget,
  setDefaultAiTarget,
  aiModelProviders,
}: Omit<AiAgentSettingsSectionProps, 'aiFeaturesEnabled' | 'setAiFeaturesEnabled' | 'setAiModelProviders' | 'mcpAllowedRoots' | 'setMcpAllowedRoots'>) {
  const selectedTarget = resolveAiTarget({
    default_ai_agent: defaultAiAgent,
    default_ai_target: defaultAiTarget,
    ai_model_providers: aiModelProviders,
  } as Settings)

  return (
    <SettingsGroup>
      <SettingsRow
        label={t('settings.aiAgents.defaultTarget')}
        description={renderDefaultAiTargetSummary(selectedTarget, aiAgentsStatus, t)}
        controlWidth="wide"
      >
        <SelectControl
          ariaLabel={t('settings.aiAgents.defaultTarget')}
          value={defaultAiTarget}
          onValueChange={(value) => {
            setDefaultAiTarget(value)
            if (value.startsWith('agent:')) {
              const agent = value.replace('agent:', '') as AiAgentId
              setDefaultAiAgent(agent)
            }
          }}
          options={buildDefaultAiTargetOptions(aiAgentsStatus, aiModelProviders, t)}
          testId="settings-default-ai-agent"
        />
      </SettingsRow>
    </SettingsGroup>
  )
}

export function AiAgentSettingsSection(options: AiAgentSettingsSectionProps) {
  const { t, aiFeaturesEnabled, setAiFeaturesEnabled } = options

  return (
    <>
      <SectionHeading title={t('settings.aiAgents.title')} />

      <SettingsGroup>
        <SettingsSwitchRow
          label={t('settings.aiFeatures.enable')}
          description={t('settings.aiFeatures.enableDescription')}
          checked={aiFeaturesEnabled}
          onChange={setAiFeaturesEnabled}
          testId="settings-ai-features-enabled"
        />
      </SettingsGroup>

      {aiFeaturesEnabled ? <AiTargetSettings {...options} /> : null}
      {accountAiActive() || options.platformCapabilities?.mcp === false ? null : (
        <McpAllowedRootsSettings t={t} roots={options.mcpAllowedRoots} onChange={options.setMcpAllowedRoots} />
      )}
    </>
  )
}

/** Tolaria Web has one target, the account's model; the desktop picks among agents and models. */
function AiTargetSettings(options: AiAgentSettingsSectionProps) {
  if (accountAiActive()) return <AccountAiModelSettings t={options.t} />
  return (
    <>
      <DefaultAiTargetRow {...options} />
      <AiTargetManagementTabs
        t={options.t}
        aiAgentsStatus={options.aiAgentsStatus}
        aiModelProviders={options.aiModelProviders}
        setAiModelProviders={options.setAiModelProviders}
        onCopyMcpConfig={options.onCopyMcpConfig}
        platformCapabilities={options.platformCapabilities}
      />
    </>
  )
}

function AiTargetManagementTabs({
  t,
  aiAgentsStatus,
  aiModelProviders,
  setAiModelProviders,
  onCopyMcpConfig,
  platformCapabilities,
}: {
  t: Translate
  aiAgentsStatus: AiAgentsStatus
  aiModelProviders: AiModelProvider[]
  setAiModelProviders: (value: AiModelProvider[]) => void
  onCopyMcpConfig?: () => void
  platformCapabilities?: PlatformCapabilities
}) {
  return (
    <Tabs defaultValue="agents" className="gap-3">
      <TabsList className="grid h-9 w-full grid-cols-3">
        <TabsTrigger value="agents">{t('settings.aiAgents.agentGroup')}</TabsTrigger>
        <TabsTrigger value="local">{t('settings.aiAgents.localGroup')}</TabsTrigger>
        <TabsTrigger value="api">{t('settings.aiAgents.apiGroup')}</TabsTrigger>
      </TabsList>
      <TabsContent value="agents" className="space-y-3">
        <AiAgentsInstalledSection t={t} aiAgentsStatus={aiAgentsStatus} />
        {onCopyMcpConfig && platformCapabilities?.mcp !== false ? <CopyMcpConfigButton t={t} onCopyMcpConfig={onCopyMcpConfig} /> : null}
      </TabsContent>
      <TabsContent value="local">
        <AiProviderSettings t={t} mode="local" providers={aiModelProviders} onChange={setAiModelProviders} />
      </TabsContent>
      <TabsContent value="api">
        <AiProviderSettings t={t} mode="api" providers={aiModelProviders} onChange={setAiModelProviders} />
      </TabsContent>
    </Tabs>
  )
}

function CopyMcpConfigButton({ t, onCopyMcpConfig }: { t: Translate; onCopyMcpConfig: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onCopyMcpConfig}
      className="w-fit gap-2"
      aria-label={t('ai.panel.copyMcpConfig')}
      data-testid="settings-copy-mcp-config"
    >
      <Copy size={15} />
      {t('ai.panel.copyMcpConfig')}
    </Button>
  )
}

function AiAgentsInstalledSection({ t, aiAgentsStatus }: { t: Translate; aiAgentsStatus: AiAgentsStatus }) {
  return (
    <div className="rounded-md border border-border bg-card p-3">
      <div className="text-sm font-medium text-foreground">{t('settings.aiAgents.installedTitle')}</div>
      <div className="mt-1 text-xs leading-5 text-muted-foreground">{t('settings.aiAgents.installedDescription')}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {AI_AGENT_DEFINITIONS.map((definition) => {
          const status = getAiAgentAvailability(aiAgentsStatus, definition.id)
          const installed = status.status === 'installed'
          return (
            <div key={definition.id} className="rounded-md border border-border bg-background px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <AiAgentIcon agent={definition.id} size={16} />
                  <div className="truncate text-sm font-medium text-foreground">{definition.label}</div>
                </div>
                <div className={installed ? 'text-xs text-[var(--feedback-success-text)]' : 'text-xs text-muted-foreground'}>
                  {installed ? t('settings.aiAgents.installed') : t('settings.aiAgents.missing')}
                </div>
              </div>
              <div className="mt-1 truncate text-xs text-muted-foreground">
                {status.version || t('settings.aiAgents.noVersion')}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function renderDefaultAiAgentSummary(defaultAiAgent: AiAgentId, aiAgentsStatus: AiAgentsStatus, t: Translate): string {
  const definition = getAiAgentDefinition(defaultAiAgent)
  const status = getAiAgentAvailability(aiAgentsStatus, defaultAiAgent)
  if (status.status === 'installed') {
    return t('settings.aiAgents.ready', {
      agent: definition.label,
      version: status.version ? ` ${status.version}` : '',
    })
  }
  return t('settings.aiAgents.notInstalled', { agent: definition.label })
}

function renderDefaultAiTargetSummary(
  target: ReturnType<typeof resolveAiTarget>,
  aiAgentsStatus: AiAgentsStatus,
  t: Translate,
): string {
  if (target.kind === 'api_model') {
    const storage =
      target.provider.api_key_storage === 'local_file'
      ? t('settings.aiAgents.apiLocalKey')
      : target.provider.api_key_env_var
          ? t('settings.aiAgents.apiEnv', {
              env: target.provider.api_key_env_var,
            })
      : t('settings.aiAgents.apiNoKey')
    return t('settings.aiAgents.apiReady', { target: target.label, storage })
  }
  return renderDefaultAiAgentSummary(target.agent, aiAgentsStatus, t)
}
