import {
	createContext,
	createElement,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
} from "react";
import type { AiAgentsStatus } from "../lib/aiAgents";
import {
	type AppLocale,
	DEFAULT_APP_LOCALE,
	getBrowserLanguagePreferences,
	resolveEffectiveLocale,
	SYSTEM_UI_LANGUAGE,
	serializeUiLanguagePreference,
	type UiLanguagePreference,
} from "../lib/i18n";
import type { ThemeMode } from "../lib/themeMode";
import { isTauri } from "../mock-tauri";
import type { Settings } from "../types";
import { resolveAllNotesFileVisibility } from "../utils/allNotesFileVisibility";
import {
	type DateDisplayFormat,
	DEFAULT_DATE_DISPLAY_FORMAT,
	isShortDateDisplayFormat,
	normalizeDateDisplayFormat,
} from "../utils/dateDisplay";
import { useAiAgentPreferences } from "./useAiAgentPreferences";
import { useDocumentThemeMode } from "./useDocumentThemeMode";
import { useEditorTypography } from "./useEditorTypography";
import { useExternalOpenFailureToast } from "./useExternalOpenFailureToast";
import { useLoadedLocale } from "./useLoadedLocale";
import { useScrollbarVisibility } from "./useScrollbarVisibility";
import { useTelemetry } from "./useTelemetry";
import { useThemeMode } from "./useThemeMode";

interface AppPreferencesConfig {
	aiAgentsStatus: AiAgentsStatus;
	onToast: (message: string | null) => void;
	saveSettings: (settings: Settings) => void | Promise<void>;
	settings: Settings;
	settingsLoaded: boolean;
}

interface AppPreferenceValues {
	appLocale: AppLocale;
	dateDisplayFormat: DateDisplayFormat;
}

const DEFAULT_APP_PREFERENCES: AppPreferenceValues = {
	appLocale: DEFAULT_APP_LOCALE,
	dateDisplayFormat: DEFAULT_DATE_DISPLAY_FORMAT,
};

const AppPreferencesContext = createContext<AppPreferenceValues>(
	DEFAULT_APP_PREFERENCES,
);

export function AppPreferencesProvider({
	appLocale = DEFAULT_APP_LOCALE,
	children,
	dateDisplayFormat = DEFAULT_DATE_DISPLAY_FORMAT,
}: {
	children: ReactNode;
	appLocale?: AppLocale;
	dateDisplayFormat?: DateDisplayFormat;
}) {
	const value = useMemo(
		() => ({ appLocale, dateDisplayFormat }),
		[appLocale, dateDisplayFormat],
	);
	return createElement(AppPreferencesContext.Provider, { value }, children);
}

export function useAppLocale(): AppLocale {
	return useContext(AppPreferencesContext).appLocale;
}

export function useDateDisplayFormat(scope?: "note-list"): DateDisplayFormat {
	const { dateDisplayFormat } = useContext(AppPreferencesContext);
	return scope !== "note-list" && isShortDateDisplayFormat(dateDisplayFormat)
		? DEFAULT_DATE_DISPLAY_FORMAT
		: dateDisplayFormat;
}

function useAppLanguage(language: Settings["ui_language"]) {
	const systemLocale = useMemo(
		() =>
			resolveEffectiveLocale(
				SYSTEM_UI_LANGUAGE,
				getBrowserLanguagePreferences(),
			),
		[],
	);
	const appLocale = useLoadedLocale(
		useMemo(
			() => resolveEffectiveLocale(language, [systemLocale]),
			[language, systemLocale],
		),
	);
	useEffect(() => {
		document.documentElement.lang = appLocale;
	}, [appLocale]);

	return { appLocale, systemLocale };
}

function useSettingsEditorTypography(settings: Settings) {
	useEditorTypography({
		fontFamily: settings.editor_font_family,
		fontSize: settings.editor_font_size,
		codeBlockFontFamily: settings.code_block_font_family,
		codeBlockFontSize: settings.code_block_font_size,
		codeBlockFontEnabled: isTauri(),
	});
}

function useDocumentThemePreferences(
	settings: Settings,
	settingsLoaded: boolean,
) {
	useThemeMode(settings.theme_mode, settingsLoaded);
	const documentThemeMode = useDocumentThemeMode();
	useScrollbarVisibility(
		settings.always_show_scrollbars,
		`${settings.theme_mode ?? ""}:${documentThemeMode}`,
	);
	return documentThemeMode;
}

function useSettingsDisplayPreferences(settings: Settings) {
	const dateDisplayFormat = useMemo(
		() =>
			normalizeDateDisplayFormat(settings.date_display_format) ??
			DEFAULT_DATE_DISPLAY_FORMAT,
		[settings.date_display_format],
	);
	const allNotesFileVisibility = useMemo(
		() => resolveAllNotesFileVisibility(settings),
		[settings],
	);
	const selectedUiLanguage: UiLanguagePreference =
		settings.ui_language ?? SYSTEM_UI_LANGUAGE;
	return {
		allNotesFileVisibility,
		dateDisplayFormat,
		selectedUiLanguage,
	};
}

interface ThemeModePreferenceConfig {
	documentThemeMode: ThemeMode;
	saveSettings: (settings: Settings) => void | Promise<void>;
	settings: Settings;
	settingsLoaded: boolean;
}

function useThemeModePreferences({
	documentThemeMode,
	saveSettings,
	settings,
	settingsLoaded,
}: ThemeModePreferenceConfig) {
	const handleToggleThemeMode = useCallback(() => {
		const theme_mode = documentThemeMode === "dark" ? "light" : "dark";
		void saveSettings({ ...settings, theme_mode });
	}, [documentThemeMode, saveSettings, settings]);
	const handleSetThemeMode = useCallback(
		(theme_mode: ThemeMode) => {
			if (!settingsLoaded) return;
			void saveSettings({ ...settings, theme_mode });
		},
		[saveSettings, settings, settingsLoaded],
	);
	return { handleSetThemeMode, handleToggleThemeMode };
}

export function useAppPreferences({
	aiAgentsStatus,
	onToast,
	saveSettings,
	settings,
	settingsLoaded,
}: AppPreferencesConfig) {
	const { appLocale, systemLocale } = useAppLanguage(settings.ui_language);
	const { allNotesFileVisibility, dateDisplayFormat, selectedUiLanguage } =
		useSettingsDisplayPreferences(settings);

	const documentThemeMode = useDocumentThemePreferences(
		settings,
		settingsLoaded,
	);
	useSettingsEditorTypography(settings);
	const { handleSetThemeMode, handleToggleThemeMode } = useThemeModePreferences(
		{
			documentThemeMode,
			saveSettings,
			settings,
			settingsLoaded,
		},
	);
	const handleSetUiLanguage = useCallback(
		(uiLanguage: UiLanguagePreference) => {
			void saveSettings({
				...settings,
				ui_language: serializeUiLanguagePreference(uiLanguage),
			});
		},
		[saveSettings, settings],
	);
	const aiAgentPreferences = useAiAgentPreferences({
		settings,
		settingsLoaded,
		saveSettings,
		aiAgentsStatus,
		onToast,
	});

	useTelemetry(settings, settingsLoaded);
	useExternalOpenFailureToast(appLocale, onToast);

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
	};
}
