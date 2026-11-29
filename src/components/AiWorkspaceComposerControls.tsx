import { CaretDown, GearSix } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { AiAgentModelCatalog, modelOptionsForAgent } from '../lib/aiAgentModels'
import { type AiAgentPermissionMode, aiAgentPermissionModeLabels } from '../lib/aiAgentPermissionMode'
import type { AiAgentId } from '../lib/aiAgents'
import type { AiTarget } from '../lib/aiTargets'
import { type AppLocale, translate } from '../lib/i18n'
import { AiTargetModelPicker } from './AiAgentModelPicker'
import type { AiWorkspaceTargetGroups } from './aiWorkspaceTargetGroups'

function PermissionPicker({
  compact = false,
  disabled,
  locale,
  permissionMode,
  side = 'bottom',
  targetKind,
  onChange,
}: {
  compact?: boolean
  disabled: boolean
  locale: AppLocale
  permissionMode: AiAgentPermissionMode
  side?: 'bottom' | 'top'
  targetKind: AiTarget['kind']
  onChange: (mode: AiAgentPermissionMode) => void
}) {
  const variant = compact ? 'ghost' : 'outline'
  const size = compact ? 'xs' : 'sm'

  if (targetKind === 'api_model') {
    return (
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled
        className="rounded-full px-2 text-[12px] text-muted-foreground"
      >
        {translate(locale, 'ai.panel.mode.chat')}
      </Button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          className={cn(
            'justify-between text-muted-foreground hover:text-foreground',
            compact ? 'rounded-full px-2 text-[12px]' : 'gap-2',
          )}
          disabled={disabled}
          aria-label={translate(locale, 'ai.workspace.permissionMode')}
          data-testid="ai-workspace-permission-trigger"
        >
          {aiAgentPermissionModeLabels(permissionMode, locale).control}
          <CaretDown size={compact ? 12 : 13} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={side} className="min-w-[180px]">
        {(['safe', 'power_user'] as const).map((mode) => (
          <DropdownMenuItem key={mode} onSelect={() => onChange(mode)}>
            {aiAgentPermissionModeLabels(mode, locale).control}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export interface ConversationComposerControlsProps {
  catalog: AiAgentModelCatalog
  catalogReady: boolean
  disabled: boolean
  groups: AiWorkspaceTargetGroups
  locale: AppLocale
  onOpenAiSettings?: () => void
  onPermissionModeChange: (mode: AiAgentPermissionMode) => void
  onSelectModel: (agentId: AiAgentId, modelId: string) => void
  onSelectTarget: (targetId: string) => void
  permissionMode: AiAgentPermissionMode
  side: 'bottom' | 'top'
  target: AiTarget
  modelOptions: ReturnType<typeof modelOptionsForAgent>
  selectedModelId: string
}

export function ConversationComposerControls(options: ConversationComposerControlsProps) {
  const {
    catalog,
    catalogReady,
    disabled,
    groups,
    locale,
    onOpenAiSettings,
    onPermissionModeChange,
    onSelectModel,
    onSelectTarget,
    permissionMode,
    side,
    target,
    modelOptions,
    selectedModelId,
  } = options
  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden"
      data-testid="ai-workspace-composer-controls"
    >
      <AiTargetModelPicker
        catalog={catalog}
        catalogReady={catalogReady}
        disabled={disabled}
        groups={groups}
        locale={locale}
        modelOptions={modelOptions}
        onSelectAgentModel={onSelectModel}
        onSelectTarget={onSelectTarget}
        selectedModelId={selectedModelId}
        selectedTarget={target}
        side={side}
      />
      <div className="flex shrink-0 items-center gap-1">
        <PermissionPicker
          compact
          disabled={disabled}
          locale={locale}
          permissionMode={permissionMode}
          side={side}
          targetKind={target.kind}
          onChange={onPermissionModeChange}
        />
        {onOpenAiSettings && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground hover:bg-[var(--hover)] hover:text-foreground"
            aria-label={translate(locale, 'ai.workspace.settings')}
            title={translate(locale, 'ai.workspace.settings')}
            onClick={onOpenAiSettings}
            data-testid="ai-workspace-composer-settings"
          >
            <GearSix size={16} weight="regular" />
          </Button>
        )}
      </div>
    </div>
  )
}
