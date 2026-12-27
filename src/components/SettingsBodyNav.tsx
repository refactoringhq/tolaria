import { Article, Robot as Bot, Cube, Flag, GitBranch, type IconProps, ListChecks, Palette, ArrowsClockwise as RefreshCw, ShieldCheck } from '@phosphor-icons/react'
import type { ComponentType } from 'react'
import type { TranslationKey } from '../lib/i18n'
import { SETTINGS_SECTION_IDS } from './settingsSectionIds'
import { Button } from './ui/button'

interface SettingsBodyNavProps {
  t: (key: TranslationKey) => string
  showGit?: boolean
  showFeatureFlags?: boolean
}

interface SettingsNavItem {
  id: string
  label: string
  Icon: ComponentType<IconProps>
}

export function SettingsBodyNav({ t, showGit = true, showFeatureFlags = false }: SettingsBodyNavProps) {
  const items: SettingsNavItem[] = [
    { id: SETTINGS_SECTION_IDS.sync, label: t('settings.sync.title'), Icon: RefreshCw },
    { id: SETTINGS_SECTION_IDS.workspaces, label: t('settings.workspaces.title'), Icon: Cube },
    ...(showGit ? [{ id: SETTINGS_SECTION_IDS.autogit, label: t('settings.autogit.title'), Icon: GitBranch }] : []),
    { id: SETTINGS_SECTION_IDS.appearance, label: t('settings.appearance.title'), Icon: Palette },
    { id: SETTINGS_SECTION_IDS.content, label: t('settings.vaultContent.title'), Icon: Article },
    { id: SETTINGS_SECTION_IDS.ai, label: t('settings.aiAgents.title'), Icon: Bot },
    { id: SETTINGS_SECTION_IDS.workflow, label: t('settings.workflow.title'), Icon: ListChecks },
    { id: SETTINGS_SECTION_IDS.privacy, label: t('settings.privacy.title'), Icon: ShieldCheck },
    ...(showFeatureFlags ? [{ id: SETTINGS_SECTION_IDS.featureFlags, label: t('settings.featureFlags.title'), Icon: Flag }] : []),
  ]

  return (
    <div className="hidden w-64 shrink-0 border-r border-border px-3 py-4 md:block">
      <div className="sticky top-0 space-y-1.5">
        {items.map((item) => (
          <Button
            key={item.id}
            type="button"
            variant="ghost"
            size="sm"
            className="h-10 w-full justify-start gap-2.5 px-2.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            onClick={() => document.getElementById(item.id)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
          >
            <item.Icon size={16} weight="regular" className="shrink-0" />
            <span className="truncate">{item.label}</span>
          </Button>
        ))}
      </div>
    </div>
  )
}
