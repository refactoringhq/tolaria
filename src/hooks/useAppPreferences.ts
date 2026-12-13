import { createContext, createElement, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react'
import type { Settings } from '../types'
import type { ThemeMode } from '../lib/themeMode'
import {
  DEFAULT_APP_LOCALE,
  SYSTEM_UI_LANGUAGE,
  getBrowserLanguagePreferences,
  resolveEffectiveLocale,
  serializeUiLanguagePreference,
  type UiLanguagePreference,
  type AppLocale,
} from '../lib/i18n'
import { DEFAULT_DATE_DISPLAY_FORMAT, isShortDateDisplayFormat, normalizeDateDisplayFormat, type DateDisplayFormat } from '../utils/dateDisplay'
import { resolveAllNotesFileVisibility } from '../utils/allNotesFileVisibility'
import { useAiAgentPreferences } from './useAiAgentPreferences'
import type { AiAgentsStatus } from '../lib/aiAgents'
import { useDocumentThemeMode } from './useDocumentThemeMode'
import { useTelemetry } from './useTelemetry'
import { useThemeMode } from './useThemeMode'
import { useLoadedLocale } from './useLoadedLocale'
import { useScrollbarVisibility } from './useScrollbarVisibility'
import { useEditorTypography } from './useEditorTypography'
import { useExternalOpenFailureToast } from './useExternalOpenFailureToast'

interface AppPreferencesConfig {
  aiAgentsStatus: AiAgentsStatus
  onToast: (message: string | null) => void
  saveSettings: (settings: Settings) => void | Promise<void>
  settings: Settings
  settingsLoaded: boolean
}

interface AppPreferenceValues {
  appLocale: AppLocale
  dateDisplayFormat: DateDisplayFormat
}

const DEFAULT_APP_PREFERENCES: AppPreferenceValues = {
  appLocale: DEFAULT_APP_LOCALE,
  dateDisplayFormat: DEFAULT_DATE_DISPLAY_FORMAT,
}

const AppPreferencesContext = createContext<AppPreferenceValues>(DEFAULT_APP_PREFERENCES)

export function AppPreferencesProvider({
  appLocale = DEFAULT_APP_LOCALE,
  children,
  dateDisplayFormat = DEFAULT_DATE_DISPLAY_FORMAT,
}: {
  children: ReactNode
  appLocale?: AppLocale
  dateDisplayFormat?: DateDisplayFormat
}) {
  const value = useMemo(() => ({ appLocale, dateDisplayFormat }), [appLocale, dateDisplayFormat])
  return createElement(AppPreferencesContext.Provider, { value }, children)
}

export function useAppLocale(): AppLocale {
  return useContext(AppPreferencesContext).appLocale
}

export function useDateDisplayFormat(scope?: 'note-list'): DateDisplayFormat {
  const { dateDisplayFormat } = useContext(AppPreferencesContext)
  return scope !== 'note-list' && isShortDateDisplayFormat(dateDisplayFormat)
    ? DEFAULT_DATE_DISPLAY_FORMAT
    : dateDisplayFormat
}

function useAppLanguage(language: Settings['ui_language']) {
  const systemLocale = useMemo(
    () => resolveEffectiveLocale(SYSTEM_UI_LANGUAGE, getBrowserLanguagePreferences()),
    [],
  )
  const appLocale = useLoadedLocale(useMemo(
    () => resolveEffectiveLocale(language, [systemLocale]),
    [language, systemLocale],
  ))
  useEffect(() => {
    document.documentElement.lang = appLocale
  }, [appLocale])

  return { appLocale, systemLocale }
}

export function useAppPreferences({
  aiAgentsStatus,
  onToast,
  saveSettings,
  settings,
  settingsLoaded,
}: AppPreferencesConfig) {
  const { appLocale, systemLocale } = useAppLanguage(settings.ui_language)
  const dateDisplayFormat = useMemo(
    () => normalizeDateDisplayFormat(settings.date_display_format) ?? DEFAULT_DATE_DISPLAY_FORMAT,
    [settings.date_display_format],
  )
  const allNotesFileVisibility = useMemo(
    () => resolveAllNotesFileVisibility(settings),
    [settings],
  )
  const selectedUiLanguage: UiLanguagePreference = settings.ui_language ?? SYSTEM_UI_LANGUAGE

  useThemeMode(settings.theme_mode, settingsLoaded)
  const documentThemeMode = useDocumentThemeMode()
  useScrollbarVisibility(settings.always_show_scrollbars, `${settings.theme_mode ?? ''}:${documentThemeMode}`)
  useEditorTypography(settings.editor_font_family, settings.editor_font_size)
  const handleToggleThemeMode = useCallback(() => {
    const theme_mode = documentThemeMode === 'dark' ? 'light' : 'dark'
    void saveSettings({ ...settings, theme_mode })
  }, [documentThemeMode, saveSettings, settings])
  const handleSetThemeMode = useCallback((theme_mode: ThemeMode) => {
    if (!settingsLoaded) return
    void saveSettings({ ...settings, theme_mode })
  }, [saveSettings, settings, settingsLoaded])
  const handleSetUiLanguage = useCallback((uiLanguage: UiLanguagePreference) => {
    void saveSettings({ ...settings, ui_language: serializeUiLanguagePreference(uiLanguage) })
  }, [saveSettings, settings])
  const aiAgentPreferences = useAiAgentPreferences({
    settings,
    settingsLoaded,
    saveSettings,
    aiAgentsStatus,
    onToast,
  })

  useTelemetry(settings, settingsLoaded)
  useExternalOpenFailureToast(appLocale, onToast)

  return {
    aiAgentPreferences,
    allNotesFileVisibility,
    appLocale,
    dateDisplayFormat,
    documentThemeMode,
    handleSetThemeMode,
    handleSetUiLanguage,
    handleToggleThemeMode,
    selectedUiLanguage,
    systemLocale,
  }
}
