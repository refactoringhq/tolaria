import { Cube, X } from '@phosphor-icons/react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FEATURE_FLAGS, readFeatureFlag, resetFeatureFlag, setFeatureFlagOverride } from '../hooks/useFeatureFlag'
import { type AiAgentsStatus, createMissingAiAgentsStatus } from '../lib/aiAgents'
import { type AppLocale, createTranslator, resolveEffectiveLocale } from '../lib/i18n'
import type { PlatformCapabilities } from '../lib/platformCapabilities'
import { trackAllNotesVisibilityChanged } from '../lib/productAnalytics'
import { isAlphaBuild, trackEvent } from '../lib/telemetry'
import type { ThemeMode } from '../lib/themeMode'
import type { Settings } from '../types'
import { type AllNotesFileVisibility, settingsWithAllNotesFileVisibility } from '../utils/allNotesFileVisibility'
import { registerMacosDismissableEscapeSurface } from '../utils/macosDismissableEscapeSurface'
import { AiAgentSettingsSection } from './AiAgentSettingsSection'
import { GitSettingsSection } from './GitSettingsSection'
import { PrivacySettingsSection } from './PrivacySettingsSection'
import { AppearanceSettingsSection, LanguageSettingsSection, SyncAndUpdatesSection } from './SettingsAppearanceSections'
import { SettingsBodyNav } from './SettingsBodyNav'
import {
  SectionHeading,
  SettingsGroup,
  SettingsRow,
  SettingsSection,
  SettingsSwitchControl,
  SettingsSwitchRow,
} from './SettingsControls'
import { EditorTypographySettings } from './SettingsEditorTypography'
import { SettingsFooter } from './SettingsFooter'
import {
  applyThemeModeSelection,
  buildSettingsFromDraft,
  createSettingsDraft,
  createSettingsDraftSetters,
  isSaveShortcut,
  type SettingsBodyProps,
  type SettingsDraft,
  type SettingsDraftSetters,
  type SettingsDraftUpdater,
  type Translate,
} from './settingsPanelModel'
import { trackSettingsPreferenceChanges, trackTelemetryConsentChange } from './settingsPreferenceTracking'
import { SETTINGS_SECTION_IDS } from './settingsSectionIds'
import type { VaultOption } from './status-bar/types'
import { Button } from './ui/button'
import { useSettingsPanelAutofocus, useSettingsPanelFocusTrap } from './useSettingsPanelFocus'
import { VaultContentSettingsSection } from './VaultContentSettingsSection'
import { WorkspaceSettingsSection } from './WorkspaceSettingsSection'

interface SettingsPanelProps {
  open: boolean
  settings: Settings
  aiAgentsStatus?: AiAgentsStatus
  initialSectionId?: string | null
  locale?: AppLocale
  systemLocale?: AppLocale
  onSave: (settings: Settings) => void
  onFeatureFlagsChanged?: () => void
  onCopyMcpConfig?: () => void
  vaults?: VaultOption[]
  defaultWorkspacePath?: string | null
  onRemoveVault?: (path: string) => void
  onReorderVaults?: (orderedPaths: string[]) => void
  onSetDefaultWorkspace?: (path: string) => void
  onUpdateWorkspaceIdentity?: (path: string, patch: Partial<VaultOption>) => void
  isGitVault?: boolean
  vaultPath?: string
  explicitOrganizationEnabled?: boolean
  onSaveExplicitOrganization?: (enabled: boolean) => void
  platformCapabilities?: PlatformCapabilities
  onClose: () => void
}

type SettingsPanelResolvedProps = Pick<
  SettingsPanelInnerProps,
  | 'aiAgentsStatus'
  | 'defaultWorkspacePath'
  | 'explicitOrganizationEnabled'
  | 'initialSectionId'
  | 'isGitVault'
  | 'locale'
  | 'systemLocale'
  | 'vaultPath'
  | 'vaults'
>

function resolveSettingsPanelLocaleProps(options: SettingsPanelProps) {
  const locale = options.locale ?? 'en'
  return {
    aiAgentsStatus: options.aiAgentsStatus ?? createMissingAiAgentsStatus(),
    initialSectionId: options.initialSectionId ?? null,
    locale,
    systemLocale: options.systemLocale ?? locale,
  }
}

function resolveSettingsPanelVaultProps(options: SettingsPanelProps) {
  return {
    defaultWorkspacePath: options.defaultWorkspacePath ?? null,
    explicitOrganizationEnabled: options.explicitOrganizationEnabled ?? true,
    isGitVault: options.isGitVault ?? true,
    vaultPath: options.vaultPath ?? '',
    vaults: options.vaults ?? [],
  }
}

function resolveSettingsPanelProps(options: SettingsPanelProps): SettingsPanelResolvedProps {
  return { ...resolveSettingsPanelLocaleProps(options), ...resolveSettingsPanelVaultProps(options) }
}

export function SettingsPanel(options: SettingsPanelProps) {
  const { open, ...panelProps } = options
  const resolved = resolveSettingsPanelProps(options)
  const { explicitOrganizationEnabled } = resolved
  const initialDraft = useMemo(
    () => createSettingsDraft(options.settings, explicitOrganizationEnabled),
    [explicitOrganizationEnabled, options.settings],
  )
  if (!open) return null

  return <SettingsPanelInner {...panelProps} {...resolved} initialDraft={initialDraft} />
}

type SettingsPanelInnerProps = Omit<
  SettingsPanelProps,
  'open' | 'explicitOrganizationEnabled' | 'aiAgentsStatus' | 'isGitVault' | 'vaultPath' | 'platformCapabilities'
> & {
  aiAgentsStatus: AiAgentsStatus
  initialDraft: SettingsDraft
  initialSectionId: string | null
  locale: AppLocale
  systemLocale: AppLocale
  isGitVault: boolean
  vaultPath: string
  explicitOrganizationEnabled: boolean
  platformCapabilities?: PlatformCapabilities
}

function useSettingsDraftActions(options: Pick<SettingsPanelInnerProps, 'initialDraft' | 'onClose' | 'onSave' | 'onSaveExplicitOrganization' | 'settings'>) {
  const { initialDraft, onClose, onSave, onSaveExplicitOrganization, settings } = options
  const [draft, setDraft] = useState(initialDraft)
  const [draftSource, setDraftSource] = useState(initialDraft)
  if (draftSource !== initialDraft) {
    setDraftSource(initialDraft)
    setDraft(initialDraft)
  }
  const updateDraft = useCallback(<Key extends keyof SettingsDraft>(key: Key, value: SettingsDraft[Key]) => {
    setDraft((current) => ({ ...current, [key]: value }))
  }, [])
  const handleGitignoredVisibilityChange = useCallback((value: boolean) => {
    updateDraft('hideGitignoredFiles', value)
    onSave({ ...settings, hide_gitignored_files: value })
  }, [onSave, settings, updateDraft])
  const handleAllNotesFileVisibilityChange = useCallback((value: AllNotesFileVisibility) => {
    trackAllNotesVisibilityChanged(draft.allNotesFileVisibility, value)
    updateDraft('allNotesFileVisibility', value)
    onSave(settingsWithAllNotesFileVisibility(settings, value))
  }, [draft.allNotesFileVisibility, onSave, settings, updateDraft])
  const handleThemeModeChange = useCallback((value: ThemeMode) => {
    updateDraft('themeMode', value)
    applyThemeModeSelection(value)
    onSave({ ...settings, theme_mode: value })
  }, [onSave, settings, updateDraft])
  const handleSave = useCallback(() => {
    trackTelemetryConsentChange(settings.analytics_enabled === true, draft.analytics)
    trackSettingsPreferenceChanges(settings, draft)
    onSave(buildSettingsFromDraft(settings, draft))
    onSaveExplicitOrganization?.(draft.explicitOrganization)
    onClose()
  }, [draft, onClose, onSave, onSaveExplicitOrganization, settings])
  return { draft, updateDraft, handleGitignoredVisibilityChange, handleAllNotesFileVisibilityChange, handleThemeModeChange, handleSave }
}

function useSettingsPanelInteractions(options: {
  backdropRef: React.RefObject<HTMLDivElement | null>
  handleSave: () => void
  initialSectionId?: string | null
  onClose: () => void
  panelRef: React.RefObject<HTMLDivElement | null>
}): void {
  const { backdropRef, handleSave, initialSectionId, onClose, panelRef } = options
  useEffect(registerMacosDismissableEscapeSurface, [])
  useSettingsPanelAutofocus(panelRef)
  useSettingsPanelFocusTrap(panelRef)
  useEffect(() => {
    if (!initialSectionId) return
    const timer = window.setTimeout(() => document.getElementById(initialSectionId)?.scrollIntoView({ block: 'start' }), 50)
    return () => window.clearTimeout(timer)
  }, [initialSectionId])
  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      } else if (isSaveShortcut(event)) {
        event.preventDefault()
        handleSave()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleSave, onClose])
  useEffect(() => {
    const backdrop = backdropRef.current
    if (!backdrop) return
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target === backdrop) onClose()
    }
    backdrop.addEventListener('click', handleBackdropClick)
    return () => backdrop.removeEventListener('click', handleBackdropClick)
  }, [backdropRef, onClose])
}

function SettingsPanelInner(options: SettingsPanelInnerProps) {
  const { settings, aiAgentsStatus, initialDraft, initialSectionId, systemLocale, onSave, onFeatureFlagsChanged, onCopyMcpConfig, vaults, defaultWorkspacePath, onRemoveVault, onReorderVaults, onSetDefaultWorkspace, onUpdateWorkspaceIdentity, isGitVault, vaultPath, onSaveExplicitOrganization, platformCapabilities, onClose } = options
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const { draft, updateDraft, handleGitignoredVisibilityChange, handleAllNotesFileVisibilityChange, handleThemeModeChange, handleSave } = useSettingsDraftActions({ initialDraft, onClose, onSave, onSaveExplicitOrganization, settings })
  const draftLocale = resolveEffectiveLocale(draft.uiLanguage, [systemLocale])
  const t = createTranslator(draftLocale)
  useSettingsPanelInteractions({ backdropRef, handleSave, initialSectionId, onClose, panelRef })

  return (
    <SettingsPanelFrame {...{ backdropRef, handleSave, onClose, panelRef, t }}>
      <SettingsBodyFromDraft
        t={t}
        onFeatureFlagsChanged={onFeatureFlagsChanged}
        draft={draft}
        locale={draftLocale}
        systemLocale={systemLocale}
        updateDraft={updateDraft}
        isGitVault={isGitVault}
        vaultPath={vaultPath}
        aiAgentsStatus={aiAgentsStatus}
        onCopyMcpConfig={onCopyMcpConfig}
        vaults={vaults ?? []}
        defaultWorkspacePath={defaultWorkspacePath}
        {...{
          onRemoveVault,
          onReorderVaults,
          onSetDefaultWorkspace,
          onUpdateWorkspaceIdentity,
        }}
        setThemeMode={handleThemeModeChange}
        setHideGitignoredFiles={handleGitignoredVisibilityChange}
        setAllNotesFileVisibility={handleAllNotesFileVisibilityChange}
        platformCapabilities={platformCapabilities}
      />
    </SettingsPanelFrame>
  )
}

interface SettingsPanelFrameProps {
  backdropRef: React.RefObject<HTMLDivElement | null>
  children: ReactNode
  handleSave: () => void
  onClose: () => void
  panelRef: React.RefObject<HTMLDivElement | null>
  t: Translate
}

function SettingsPanelFrame({ backdropRef, children, handleSave, onClose, panelRef, t }: SettingsPanelFrameProps) {
  return (
    <div
      ref={backdropRef}
      className="fixed inset-0 z-[1300] flex items-center justify-center"
      style={{ background: 'var(--shadow-overlay)' }}
      data-testid="settings-panel"
    >
      <SettingsBackdropCloseButton onClose={onClose} t={t} />
      <div
        ref={panelRef}
        className="relative rounded-lg border border-border bg-background shadow-[0_18px_55px_var(--shadow-dialog)]"
        style={{
          width: 'min(960px, calc(100vw - 48px))',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <SettingsHeader onClose={onClose} t={t} />
        {children}
        <SettingsFooter onClose={onClose} onSave={handleSave} t={t} />
      </div>
    </div>
  )
}

function SettingsBackdropCloseButton({ onClose, t }: { onClose: () => void; t: Translate }) {
  return (
    <button
      type="button"
      aria-label={t('settings.close')}
      className="absolute inset-0 cursor-default border-0 bg-transparent p-0"
      onClick={onClose}
    />
  )
}

function SettingsHeader({ onClose, t }: { onClose: () => void; t: Translate }) {
  return (
    <div
      className="flex items-center justify-between shrink-0"
      style={{
        height: 56,
        padding: '0 24px',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--foreground)' }}>{t('settings.title')}</span>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onClose}
        title={t('settings.close')}
        aria-label={t('settings.close')}
      >
        <X size={16} />
      </Button>
    </div>
  )
}

type SettingsBodyFromDraftProps = Omit<SettingsBodyProps, keyof SettingsDraft | keyof SettingsDraftSetters> &
  Pick<SettingsBodyProps, 'setThemeMode' | 'setHideGitignoredFiles' | 'setAllNotesFileVisibility'> & {
    draft: SettingsDraft
    updateDraft: SettingsDraftUpdater
    onFeatureFlagsChanged?: () => void
  }

function SettingsBodyFromDraft({
  draft,
  updateDraft,
  setThemeMode,
  setHideGitignoredFiles,
  setAllNotesFileVisibility,
  onFeatureFlagsChanged,
  ...bodyProps
}: SettingsBodyFromDraftProps) {
  return (
    <SettingsBody
      {...bodyProps}
      onFeatureFlagsChanged={onFeatureFlagsChanged}
      {...draft}
      {...createSettingsDraftSetters(draft, updateDraft)}
      setThemeMode={setThemeMode}
      setHideGitignoredFiles={setHideGitignoredFiles}
      setAllNotesFileVisibility={setAllNotesFileVisibility}
    />
  )
}

function SettingsBody(props: SettingsBodyProps & { onFeatureFlagsChanged?: () => void }) {
  const showFeatureFlags = typeof isAlphaBuild === 'function' && isAlphaBuild()
  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <SettingsBodyNav t={props.t} showFeatureFlags={showFeatureFlags} />
      <div className="min-w-0 flex-1 overflow-auto px-6 py-4" data-testid="settings-scroll-area">
        <SettingsSyncAndAppearanceSections {...props} />
        <SettingsContentSections {...props} />
        <SettingsAgentWorkflowSections {...props} />
        {showFeatureFlags && <SettingsFeatureFlagsSection t={props.t} onFeatureFlagsChanged={props.onFeatureFlagsChanged} />}
      </div>
    </div>
  )
}

function SettingsFeatureFlagsSection({ t, onFeatureFlagsChanged }: { t: SettingsBodyProps['t']; onFeatureFlagsChanged?: () => void }) {
  const [, refresh] = useState(0)
  return (
    <SettingsSection id={SETTINGS_SECTION_IDS.featureFlags}>
      <SectionHeading title={t('settings.featureFlags.title')} />
      <SettingsGroup>
        {FEATURE_FLAGS.map((flag) => (
          <SettingsRow key={flag.name} label={flag.name} description={t(flag.descriptionKey)} controlWidth="auto">
            <div className="flex items-center justify-between gap-3 lg:justify-end">
              <span className="min-w-10 text-xs text-muted-foreground" aria-live="polite">
                {readFeatureFlag(flag.name) ? t('settings.featureFlags.on') : t('settings.featureFlags.off')}
              </span>
              <SettingsSwitchControl label={t('settings.featureFlags.toggle', { name: flag.name })}
                checked={readFeatureFlag(flag.name)}
                onChange={(enabled) => {
                  setFeatureFlagOverride(flag.name, enabled)
                  onFeatureFlagsChanged?.()
                  trackEvent('feature_flag_override_changed', { flag: flag.name, enabled: Number(enabled) })
                  refresh((value) => value + 1)
                }} />
              <Button type="button" variant="ghost" size="sm"
                onClick={() => {
                  resetFeatureFlag(flag.name)
                  onFeatureFlagsChanged?.()
                  trackEvent('feature_flag_override_reset', { flag: flag.name })
                  refresh((value) => value + 1)
                }}
                aria-label={t('settings.featureFlags.reset', { name: flag.name })}>
                {t('settings.featureFlags.resetLabel')}
              </Button>
            </div>
          </SettingsRow>
        ))}
      </SettingsGroup>
    </SettingsSection>
  )
}

function SettingsSyncAndAppearanceSections(options: SettingsBodyProps) {
  const { t, locale, systemLocale, multiWorkspaceEnabled, setMultiWorkspaceEnabled, vaults, defaultWorkspacePath, onRemoveVault, onReorderVaults, onSetDefaultWorkspace, onUpdateWorkspaceIdentity, themeMode, setThemeMode, uiLanguage, setUiLanguage, dateDisplayFormat, setDateDisplayFormat, alwaysShowScrollbars, setAlwaysShowScrollbars } = options
  return (
    <>
      <SettingsSection id={SETTINGS_SECTION_IDS.sync} showDivider={false}>
        <SyncAndUpdatesSection {...options} />
      </SettingsSection>
      <SettingsSection id={SETTINGS_SECTION_IDS.workspaces}>
        <SectionHeading icon={<Cube size={16} aria-hidden="true" />} title={t('settings.workspaces.title')} />
        <WorkspaceSettingsSection
          defaultWorkspacePath={defaultWorkspacePath}
          enabled={multiWorkspaceEnabled}
          locale={locale}
          onEnabledChange={setMultiWorkspaceEnabled}
          {...{
            onRemoveVault,
            onReorderVaults,
            onSetDefaultWorkspace,
            onUpdateWorkspaceIdentity,
          }}
          vaults={vaults}
        />
      </SettingsSection>
      {options.platformCapabilities?.git !== false && (
        <SettingsSection id={SETTINGS_SECTION_IDS.autogit}>
          <GitSettingsSection {...options} />
        </SettingsSection>
      )}

      <SettingsSection id={SETTINGS_SECTION_IDS.appearance}>
        <SectionHeading title={t('settings.appearance.title')} />
        <SettingsGroup>
          <AppearanceSettingsSection
            t={t}
            themeMode={themeMode}
            setThemeMode={setThemeMode}
            dateDisplayFormat={dateDisplayFormat}
            setDateDisplayFormat={setDateDisplayFormat}
            alwaysShowScrollbars={alwaysShowScrollbars}
            setAlwaysShowScrollbars={setAlwaysShowScrollbars}
          />
          <EditorTypographySettings {...options} />
          <LanguageSettingsSection
            t={t}
            locale={locale}
            systemLocale={systemLocale}
            uiLanguage={uiLanguage}
            setUiLanguage={setUiLanguage}
          />
        </SettingsGroup>
      </SettingsSection>
    </>
  )
}

function SettingsContentSections(options: SettingsBodyProps) {
  const { t, defaultNoteWidth, setDefaultNoteWidth, sidebarTypePluralizationEnabled, setSidebarTypePluralizationEnabled, initialH1AutoRename, setInitialH1AutoRename, hideGitignoredFiles, setHideGitignoredFiles, allNotesFileVisibility, setAllNotesFileVisibility } = options
  return (
    <SettingsSection id={SETTINGS_SECTION_IDS.content}>
      <VaultContentSettingsSection
        t={t}
        defaultNoteWidth={defaultNoteWidth}
        setDefaultNoteWidth={setDefaultNoteWidth}
        sidebarTypePluralizationEnabled={sidebarTypePluralizationEnabled}
        setSidebarTypePluralizationEnabled={setSidebarTypePluralizationEnabled}
        initialH1AutoRename={initialH1AutoRename}
        setInitialH1AutoRename={setInitialH1AutoRename}
        hideGitignoredFiles={hideGitignoredFiles}
        setHideGitignoredFiles={setHideGitignoredFiles}
        allNotesFileVisibility={allNotesFileVisibility}
        setAllNotesFileVisibility={setAllNotesFileVisibility}
      />
    </SettingsSection>
  )
}

function SettingsAgentWorkflowSections(options: SettingsBodyProps) {
  const { t, autoAdvanceInboxAfterOrganize, setAutoAdvanceInboxAfterOrganize, aiFeaturesEnabled, setAiFeaturesEnabled, aiAgentsStatus, defaultAiAgent, setDefaultAiAgent, defaultAiTarget, setDefaultAiTarget, aiModelProviders, setAiModelProviders, onCopyMcpConfig, mcpAllowedRoots, setMcpAllowedRoots, explicitOrganization, setExplicitOrganization, crashReporting, setCrashReporting, analytics, setAnalytics } = options
  return (
    <>
      <SettingsSection id={SETTINGS_SECTION_IDS.ai}>
        <AiAgentSettingsSection
          t={t}
          aiFeaturesEnabled={aiFeaturesEnabled}
          setAiFeaturesEnabled={setAiFeaturesEnabled}
          aiAgentsStatus={aiAgentsStatus}
          defaultAiAgent={defaultAiAgent}
          setDefaultAiAgent={setDefaultAiAgent}
          defaultAiTarget={defaultAiTarget}
          setDefaultAiTarget={setDefaultAiTarget}
          aiModelProviders={aiModelProviders}
          setAiModelProviders={setAiModelProviders}
          onCopyMcpConfig={onCopyMcpConfig}
          mcpAllowedRoots={mcpAllowedRoots}
          setMcpAllowedRoots={setMcpAllowedRoots}
        />
      </SettingsSection>

      <SettingsSection id={SETTINGS_SECTION_IDS.workflow}>
        <OrganizationWorkflowSection
          t={t}
          checked={explicitOrganization}
          onChange={setExplicitOrganization}
          autoAdvanceInboxAfterOrganize={autoAdvanceInboxAfterOrganize}
          onChangeAutoAdvanceInboxAfterOrganize={setAutoAdvanceInboxAfterOrganize}
        />
      </SettingsSection>

      <SettingsSection id={SETTINGS_SECTION_IDS.privacy}>
        <PrivacySettingsSection
          t={t}
          crashReporting={crashReporting}
          setCrashReporting={setCrashReporting}
          analytics={analytics}
          setAnalytics={setAnalytics}
        />
      </SettingsSection>
    </>
  )
}

function OrganizationWorkflowSection({
  t,
  checked,
  onChange,
  autoAdvanceInboxAfterOrganize,
  onChangeAutoAdvanceInboxAfterOrganize,
}: {
  t: Translate
  checked: boolean
  onChange: (value: boolean) => void
  autoAdvanceInboxAfterOrganize: boolean
  onChangeAutoAdvanceInboxAfterOrganize: (value: boolean) => void
}) {
  return (
    <>
      <SectionHeading title={t('settings.workflow.title')} />

      <SettingsGroup>
        <SettingsSwitchRow
          label={t('settings.workflow.explicit')}
          description={t('settings.workflow.explicitDescription')}
          checked={checked}
          onChange={onChange}
          testId="settings-explicit-organization"
        />

        <SettingsSwitchRow
          label={t('settings.workflow.autoAdvance')}
          description={t('settings.workflow.autoAdvanceDescription')}
          checked={autoAdvanceInboxAfterOrganize}
          onChange={onChangeAutoAdvanceInboxAfterOrganize}
          testId="settings-auto-advance-inbox-after-organize"
        />
      </SettingsGroup>
    </>
  )
}
