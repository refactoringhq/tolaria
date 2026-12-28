import { invoke } from "@tauri-apps/api/core";
import {
	type Dispatch,
	type SetStateAction,
	useCallback,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import {
	getAccountAi,
	subscribeAccountAi,
} from "../lib/accountAi/accountAiStore";
import {
	withAccountAiModel,
	withoutAccountAiModel,
} from "../lib/accountAi/accountAiTarget";
import { normalizeStoredAiAgent } from "../lib/aiAgents";
import { normalizeAiModelProviders } from "../lib/aiTargets";
import {
	DEFAULT_EDITOR_TAB_INDENT_WIDTH,
	resolveEditorTabIndentWidth,
	setEditorTabIndentWidth,
} from "../lib/editorTabIndentWidth";
import {
	normalizeEditorFontFamily,
	normalizeEditorFontSize,
} from "../lib/editorTypography";
import { shouldHideGitignoredFiles } from "../lib/gitignoredVisibility";
import {
	notifyGitignoredVisibilityChanged,
	TOGGLE_GITIGNORED_VISIBILITY_EVENT,
} from "../lib/gitignoredVisibilityEvents";
import { serializeUiLanguagePreference } from "../lib/i18n";
import { trackThemeModeChanged } from "../lib/productAnalytics";
import {
	normalizeReleaseChannel,
	serializeReleaseChannel,
} from "../lib/releaseChannel";
import {
	DEFAULT_THEME_MODE,
	normalizeThemeMode,
	type ThemeMode,
} from "../lib/themeMode";
import { isTauri, mockInvoke } from "../mock-tauri";
import type { Settings } from "../types";
import { normalizeDateDisplayFormat } from "../utils/dateDisplay";
import { normalizeNoteWidthMode } from "../utils/noteWidth";

type UnknownRecord = Record<string, unknown>;
type AiWorkspaceConversationSetting = NonNullable<
	Settings["ai_workspace_conversations"]
>[number];

const ignoreSaveResult = () => {};

async function invokeNativeIfAvailable<T>(
	command: string,
	tauriArgs: Record<string, unknown>,
): Promise<T | undefined> {
	try {
		return await invoke<T>(command, tauriArgs);
	} catch (err) {
		if (isTauri()) throw err;
		return undefined;
	}
}

async function tauriCall<T>(
	command: string,
	tauriArgs: Record<string, unknown>,
	mockArgs?: Record<string, unknown>,
): Promise<T> {
	if (isTauri()) return invoke<T>(command, tauriArgs);

	const nativeResult = await invokeNativeIfAvailable<T>(command, tauriArgs);
	if (nativeResult !== undefined) return nativeResult;

	return mockInvoke<T>(command, mockArgs ?? tauriArgs);
}

const EMPTY_SETTINGS: Settings = {
	auto_pull_interval_minutes: null,
	git_enabled: null,
	git_path: null,
	git_provider: null,
	git_wsl_distro: null,
	autogit_enabled: null,
	autogit_use_ai_commit_messages: null,
	autogit_idle_threshold_seconds: null,
	autogit_inactive_threshold_seconds: null,
	auto_advance_inbox_after_organize: null,
	telemetry_consent: null,
	crash_reporting_enabled: null,
	analytics_enabled: null,
	anonymous_id: null,
	release_channel: null,
	automatic_update_checks_enabled: null,
	theme_mode: null,
	ui_language: null,
	date_display_format: null,
	always_show_scrollbars: null,
	editor_font_family: null,
	editor_font_size: null,
	code_block_font_family: null,
	code_block_font_size: null,
	editor_tab_indent_width: DEFAULT_EDITOR_TAB_INDENT_WIDTH,
	note_width_mode: null,
	sidebar_type_pluralization_enabled: null,
	default_ai_agent: null,
	ai_features_enabled: null,
	default_ai_target: null,
	ai_model_providers: null,
	ai_workspace_conversations: null,
	hide_gitignored_files: null,
	all_notes_show_pdfs: null,
	all_notes_show_images: null,
	all_notes_show_unsupported: null,
	multi_workspace_enabled: null,
	mcp_allowed_roots: null,
	export_folder: null,
};

function nullableBoolean(value: boolean | null | undefined): boolean | null {
	return value ?? null;
}

function nonEmptyArrayOrNull<T>(items: T[]): T[] | null {
	return items.length > 0 ? items : null;
}

function normalizeAllowedRoots(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	const roots = value.map(trimmedString).filter(Boolean);
	return [...new Set(roots)];
}

function normalizeEditorTypographySettings(
	settings: Settings,
): Pick<
	Settings,
	| "editor_font_family"
	| "editor_font_size"
	| "code_block_font_family"
	| "code_block_font_size"
> {
	return {
		editor_font_family: normalizeEditorFontFamily(settings.editor_font_family),
		editor_font_size: normalizeEditorFontSize(settings.editor_font_size),
		code_block_font_family: normalizeEditorFontFamily(
			settings.code_block_font_family,
		),
		code_block_font_size: normalizeEditorFontSize(
			settings.code_block_font_size,
		),
	};
}

function normalizeAiSettings(
	settings: Settings,
): Pick<
	Settings,
	| "ai_features_enabled"
	| "default_ai_agent"
	| "default_ai_target"
	| "ai_model_providers"
	| "ai_workspace_conversations"
> {
	return {
		ai_features_enabled: nullableBoolean(settings.ai_features_enabled),
		default_ai_agent: normalizeStoredAiAgent(settings.default_ai_agent),
		default_ai_target: settings.default_ai_target?.trim() || null,
		ai_model_providers: nonEmptyArrayOrNull(
			normalizeAiModelProviders(settings.ai_model_providers),
		),
		ai_workspace_conversations: normalizeAiWorkspaceConversations(
			settings.ai_workspace_conversations,
		),
	};
}

function normalizeSettings(settings: Settings): Settings {
	return {
		...settings,
		git_enabled: nullableBoolean(settings.git_enabled),
		git_path: nullableTrimmedString(settings.git_path),
		git_provider: normalizeGitProvider(settings.git_provider),
		git_wsl_distro: nullableTrimmedString(settings.git_wsl_distro),
		autogit_use_ai_commit_messages: nullableBoolean(
			settings.autogit_use_ai_commit_messages,
		),
		release_channel: serializeReleaseChannel(
			normalizeReleaseChannel(settings.release_channel),
		),
		automatic_update_checks_enabled: nullableBoolean(
			settings.automatic_update_checks_enabled,
		),
		theme_mode: normalizeThemeMode(settings.theme_mode),
		ui_language: serializeUiLanguagePreference(settings.ui_language),
		date_display_format: normalizeDateDisplayFormat(
			settings.date_display_format,
		),
		always_show_scrollbars: nullableBoolean(settings.always_show_scrollbars),
		...normalizeEditorTypographySettings(settings),
		editor_tab_indent_width: resolveEditorTabIndentWidth(
			settings.editor_tab_indent_width,
		),
		note_width_mode: normalizeNoteWidthMode(settings.note_width_mode),
		sidebar_type_pluralization_enabled: nullableBoolean(
			settings.sidebar_type_pluralization_enabled,
		),
		...normalizeAiSettings(settings),
		hide_gitignored_files: nullableBoolean(settings.hide_gitignored_files),
		all_notes_show_pdfs: nullableBoolean(settings.all_notes_show_pdfs),
		all_notes_show_images: nullableBoolean(settings.all_notes_show_images),
		all_notes_show_unsupported: nullableBoolean(
			settings.all_notes_show_unsupported,
		),
		multi_workspace_enabled: nullableBoolean(settings.multi_workspace_enabled),
		mcp_allowed_roots: nonEmptyArrayOrNull(
			normalizeAllowedRoots(settings.mcp_allowed_roots),
		),
		export_folder: nullableTrimmedString(settings.export_folder),
	};
}

function persistLegacyThemeModeMigration(
	source: Settings,
	normalized: Settings,
): void {
	const storedThemeMode: unknown = source.theme_mode;
	if (storedThemeMode !== "hybrid") return;

	void tauriCall<null>("save_settings", { settings: normalized }).catch(
		(error: unknown) =>
			console.warn("Failed to migrate legacy theme setting:", error),
	);
}

function normalizeGitProvider(value: unknown): Settings["git_provider"] {
	const provider = trimmedString(value).toLowerCase();
	return provider === "native" || provider === "wsl" ? provider : null;
}

function isRecord(value: unknown): value is UnknownRecord {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function trimmedString(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

function nullableTrimmedString(value: unknown): string | null {
	const trimmed = trimmedString(value);
	return trimmed || null;
}

function normalizeAiWorkspaceConversation(
	setting: unknown,
): AiWorkspaceConversationSetting | null {
	if (!isRecord(setting)) return null;
	const id = trimmedString(setting.id);
	const title = trimmedString(setting.title);
	if (!id || !title) return null;
	return {
		archived: setting.archived === true,
		id,
		model_id: nullableTrimmedString(setting.model_id),
		target_id: nullableTrimmedString(setting.target_id),
		title,
	};
}

function normalizeAiWorkspaceConversations(
	settings: Settings["ai_workspace_conversations"],
) {
	const conversations = (Array.isArray(settings) ? settings : [])
		.map(normalizeAiWorkspaceConversation)
		.filter(
			(conversation): conversation is AiWorkspaceConversationSetting =>
				conversation !== null,
		);

	return conversations.length > 0 ? conversations : null;
}

function effectiveThemeMode(settings: Settings): ThemeMode {
	return normalizeThemeMode(settings.theme_mode) ?? DEFAULT_THEME_MODE;
}

function useLoadSettings(
	setSettings: Dispatch<SetStateAction<Settings>>,
	setLoaded: Dispatch<SetStateAction<boolean>>,
): void {
	useEffect(() => {
		let active = true;
		void tauriCall<Settings>("get_settings", {})
			.then((value) => {
				if (!active) return;
				const normalizedSettings = normalizeSettings(value);
				setEditorTabIndentWidth(normalizedSettings.editor_tab_indent_width);
				setSettings(normalizedSettings);
				persistLegacyThemeModeMigration(value, normalizedSettings);
			})
			.catch((error: unknown) => {
				console.warn("Failed to load settings:", error);
			})
			.finally(() => {
				if (active) setLoaded(true);
			});
		return () => {
			active = false;
		};
	}, [setSettings, setLoaded]);
}

export function useSettings() {
	const [settings, setSettings] = useState<Settings>(EMPTY_SETTINGS);
	const [loaded, setLoaded] = useState(false);
	useLoadSettings(setSettings, setLoaded);

	const saveSettings = useCallback(
		async (
			newSettings: Settings,
			onComplete: (succeeded: boolean) => void = ignoreSaveResult,
		) => {
			const previousHideGitignored = shouldHideGitignoredFiles(settings);
			const previousThemeMode = effectiveThemeMode(settings);
			const normalizedSettings = normalizeSettings(
				withoutAccountAiModel(newSettings, settings),
			);
			try {
				await tauriCall<null>("save_settings", {
					settings: normalizedSettings,
				});
				setEditorTabIndentWidth(normalizedSettings.editor_tab_indent_width);
				setSettings(normalizedSettings);
				const nextThemeMode = effectiveThemeMode(normalizedSettings);
				if (previousThemeMode !== nextThemeMode) {
					trackThemeModeChanged(nextThemeMode);
				}
				const nextHideGitignored =
					shouldHideGitignoredFiles(normalizedSettings);
				if (previousHideGitignored !== nextHideGitignored) {
					notifyGitignoredVisibilityChanged(nextHideGitignored);
				}
				onComplete(true);
			} catch (err) {
				console.error("Failed to save settings:", err);
				onComplete(false);
			}
		},
		[settings],
	);

	useEffect(() => {
		if (typeof window === "undefined") return;

		const handleToggleGitignoredVisibility = () => {
			void saveSettings({
				...settings,
				hide_gitignored_files: !shouldHideGitignoredFiles(settings),
			});
		};

		window.addEventListener(
			TOGGLE_GITIGNORED_VISIBILITY_EVENT,
			handleToggleGitignoredVisibility,
		);
		return () => {
			window.removeEventListener(
				TOGGLE_GITIGNORED_VISIBILITY_EVENT,
				handleToggleGitignoredVisibility,
			);
		};
	}, [saveSettings, settings]);

	const accountAi = useSyncExternalStore(subscribeAccountAi, getAccountAi);
	const effectiveSettings = useMemo(
		() => withAccountAiModel(settings, accountAi),
		[settings, accountAi],
	);

	return { settings: effectiveSettings, loaded, saveSettings };
}
