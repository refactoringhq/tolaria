import {
	type AiAgentId,
	type AiAgentsStatus,
	resolveDefaultAiAgent,
} from "../lib/aiAgents";
import { areAiFeaturesEnabled } from "../lib/aiFeatures";
import {
	type AiModelProvider,
	normalizeAiModelProviders,
	resolveAiTarget,
} from "../lib/aiTargets";
import { areAutomaticUpdateChecksEnabled } from "../lib/automaticUpdateChecks";
import {
	DEFAULT_EDITOR_TAB_INDENT_WIDTH,
	resolveEditorTabIndentWidth,
} from "../lib/editorTabIndentWidth";
import {
	DEFAULT_CODE_BLOCK_FONT_SIZE,
	type EditorFontChoice,
	editorFontChoice,
	normalizeEditorFontFamily,
	resolveEditorFontSize,
	serializeCodeBlockFontSize,
	serializeEditorFontFamily,
	serializeEditorFontSize,
} from "../lib/editorTypography";
import { shouldHideGitignoredFiles } from "../lib/gitignoredVisibility";
import { areGitFeaturesEnabled } from "../lib/gitSettings";
import {
	type AppLocale,
	type createTranslator,
	SYSTEM_UI_LANGUAGE,
	serializeUiLanguagePreference,
	type UiLanguagePreference,
} from "../lib/i18n";
import type { PlatformCapabilities } from "../lib/platformCapabilities";
import {
	normalizeReleaseChannel,
	type ReleaseChannel,
	serializeReleaseChannel,
} from "../lib/releaseChannel";
import { isAlwaysShowScrollbarsEnabled } from "../lib/scrollbarVisibility";
import {
	applyThemeSelectionToDocument,
	DEFAULT_THEME_MODE,
	readStoredThemeMode,
	type ThemeMode,
	writeStoredThemeMode,
} from "../lib/themeMode";
import { isTauri } from "../mock-tauri";
import type {
	FirstDayOfWeek,
	GitProviderId,
	NoteWidthMode,
	Settings,
} from "../types";
import {
	type AllNotesFileVisibility,
	resolveAllNotesFileVisibility,
	settingsWithAllNotesFileVisibility,
} from "../utils/allNotesFileVisibility";
import {
	type DateDisplayFormat,
	DEFAULT_DATE_DISPLAY_FORMAT,
	normalizeDateDisplayFormat,
} from "../utils/dateDisplay";
import {
	DEFAULT_NOTE_WIDTH_MODE,
	normalizeNoteWidthMode,
} from "../utils/noteWidth";
import type { VaultOption } from "./status-bar/types";

export interface SettingsDraft {
	pullInterval: number;
	gitFeaturesEnabled: boolean;
	gitProvider: GitProviderId;
	gitWslDistro: string | null;
	autoGitEnabled: boolean;
	autoGitAiCommitMessagesEnabled: boolean;
	autoGitIdleThresholdSeconds: number;
	autoGitInactiveThresholdSeconds: number;
	autoAdvanceInboxAfterOrganize: boolean;
	aiFeaturesEnabled: boolean;
	defaultAiAgent: AiAgentId;
	defaultAiTarget: string;
	aiModelProviders: AiModelProvider[];
	releaseChannel: ReleaseChannel;
	automaticUpdateChecksEnabled: boolean;
	themeMode: ThemeMode;
	uiLanguage: UiLanguagePreference;
	dateDisplayFormat: DateDisplayFormat;
	firstDayOfWeek: FirstDayOfWeek;
	alwaysShowScrollbars: boolean;
	editorFontChoice: EditorFontChoice;
	editorCustomFont: string;
	editorFontSize: number;
	codeBlockFontChoice: EditorFontChoice;
	codeBlockCustomFont: string;
	codeBlockFontSize: number;
	editorTabIndentWidth: number;
	defaultNoteWidth: NoteWidthMode;
	sidebarTypePluralizationEnabled: boolean;
	initialH1AutoRename: boolean;
	hideGitignoredFiles: boolean;
	allNotesFileVisibility: AllNotesFileVisibility;
	multiWorkspaceEnabled: boolean;
	mcpAllowedRoots: string[];
	exportFolder: string | null;
	crashReporting: boolean;
	analytics: boolean;
	explicitOrganization: boolean;
}

export type SettingsDraftSetters = {
	[Key in keyof SettingsDraft as `set${Capitalize<Key>}`]: (
		value: SettingsDraft[Key],
	) => void;
};

export type SettingsDraftUpdater = <Key extends keyof SettingsDraft>(
	key: Key,
	value: SettingsDraft[Key],
) => void;

export type SettingsBodyProps = SettingsDraft &
	SettingsDraftSetters & {
		t: Translate;
		isGitVault: boolean;
		vaultPath: string;
		aiAgentsStatus: AiAgentsStatus;
		onCopyMcpConfig?: () => void;
		locale: AppLocale;
		systemLocale: AppLocale;
		vaults: VaultOption[];
		defaultWorkspacePath?: string | null;
		onRemoveVault?: (path: string) => void;
		onReorderVaults?: (orderedPaths: string[]) => void;
		onSetDefaultWorkspace?: (path: string) => void;
		onUpdateWorkspaceIdentity?: (
			path: string,
			patch: Partial<VaultOption>,
		) => void;
		platformCapabilities?: PlatformCapabilities;
	};

function draftSetterName(key: keyof SettingsDraft): string {
	return `set${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

export function createSettingsDraftSetters(
	draft: SettingsDraft,
	updateDraft: SettingsDraftUpdater,
): SettingsDraftSetters {
	const keys = Object.keys(draft) as (keyof SettingsDraft)[];
	const setters = keys.map((key) => [
		draftSetterName(key),
		(value: SettingsDraft[typeof key]) => updateDraft(key, value),
	]);
	return Object.fromEntries(setters) as SettingsDraftSetters;
}

export const PULL_INTERVAL_OPTIONS = [1, 2, 5, 10, 15, 30] as const;
const DEFAULT_AUTOGIT_IDLE_THRESHOLD_SECONDS = 90;
const DEFAULT_AUTOGIT_INACTIVE_THRESHOLD_SECONDS = 30;
export type Translate = ReturnType<typeof createTranslator>;

export function isSaveShortcut(event: {
	ctrlKey: boolean;
	key: string;
	metaKey: boolean;
}): boolean {
	return event.key === "Enter" && (event.metaKey || event.ctrlKey);
}

function createSyncDraft(settings: Settings) {
	return {
		pullInterval: settings.auto_pull_interval_minutes ?? 5,
		gitFeaturesEnabled: areGitFeaturesEnabled(settings),
		gitProvider: normalizeSettingsGitProvider(settings.git_provider),
		gitWslDistro: settings.git_wsl_distro?.trim() || null,
		autoGitEnabled: settings.autogit_enabled === true,
		autoGitAiCommitMessagesEnabled:
			settings.autogit_use_ai_commit_messages ?? false,
		autoGitIdleThresholdSeconds: sanitizePositiveInteger(
			settings.autogit_idle_threshold_seconds,
			DEFAULT_AUTOGIT_IDLE_THRESHOLD_SECONDS,
		),
		autoGitInactiveThresholdSeconds: sanitizePositiveInteger(
			settings.autogit_inactive_threshold_seconds,
			DEFAULT_AUTOGIT_INACTIVE_THRESHOLD_SECONDS,
		),
	};
}

function createAgentAndUpdateDraft(settings: Settings) {
	return {
		aiFeaturesEnabled: areAiFeaturesEnabled(settings),
		defaultAiAgent: resolveDefaultAiAgent(settings.default_ai_agent),
		defaultAiTarget: resolveAiTarget(settings).id,
		aiModelProviders: normalizeAiModelProviders(settings.ai_model_providers),
		releaseChannel: normalizeReleaseChannel(settings.release_channel),
		automaticUpdateChecksEnabled: areAutomaticUpdateChecksEnabled(settings),
		mcpAllowedRoots: settings.mcp_allowed_roots ?? [],
		exportFolder: settings.export_folder ?? null,
	};
}

function createEditorTypographyDraft(
	settings: Settings,
): Pick<
	SettingsDraft,
	| "editorFontChoice"
	| "editorCustomFont"
	| "editorFontSize"
	| "editorTabIndentWidth"
	| "codeBlockFontChoice"
	| "codeBlockCustomFont"
	| "codeBlockFontSize"
> {
	const fontChoice = editorFontChoice(settings.editor_font_family);
	const codeBlockFontChoice = editorFontChoice(settings.code_block_font_family);
	return {
		editorFontChoice: fontChoice,
		editorCustomFont:
			fontChoice === "custom"
				? (normalizeEditorFontFamily(settings.editor_font_family) ?? "")
				: "",
		editorFontSize: resolveEditorFontSize(settings.editor_font_size),
		editorTabIndentWidth: resolveEditorTabIndentWidth(
			settings.editor_tab_indent_width,
		),
		codeBlockFontChoice,
		codeBlockCustomFont:
			codeBlockFontChoice === "custom"
				? (normalizeEditorFontFamily(settings.code_block_font_family) ?? "")
				: "",
		codeBlockFontSize: resolveEditorFontSize(
			settings.code_block_font_size ?? DEFAULT_CODE_BLOCK_FONT_SIZE,
		),
	};
}

function createAppearanceDraft(
	settings: Settings,
): Pick<
	SettingsDraft,
	| "themeMode"
	| "uiLanguage"
	| "dateDisplayFormat"
	| "firstDayOfWeek"
	| "alwaysShowScrollbars"
	| "defaultNoteWidth"
> {
	return {
		themeMode: resolveSettingsDraftThemeMode(settings.theme_mode),
		uiLanguage: settings.ui_language ?? SYSTEM_UI_LANGUAGE,
		dateDisplayFormat:
			normalizeDateDisplayFormat(settings.date_display_format) ??
			DEFAULT_DATE_DISPLAY_FORMAT,
		firstDayOfWeek:
			settings.first_day_of_week === "monday" ? "monday" : "sunday",
		alwaysShowScrollbars: isAlwaysShowScrollbarsEnabled(
			settings.always_show_scrollbars,
		),
		defaultNoteWidth:
			normalizeNoteWidthMode(settings.note_width_mode) ??
			DEFAULT_NOTE_WIDTH_MODE,
	};
}

function createVaultContentDraft(settings: Settings) {
	return {
		sidebarTypePluralizationEnabled:
			settings.sidebar_type_pluralization_enabled ?? true,
		initialH1AutoRename: settings.initial_h1_auto_rename_enabled ?? true,
		hideGitignoredFiles: shouldHideGitignoredFiles(settings),
		allNotesFileVisibility: resolveAllNotesFileVisibility(settings),
		multiWorkspaceEnabled: settings.multi_workspace_enabled === true,
		crashReporting: settings.crash_reporting_enabled === true,
		analytics: settings.analytics_enabled ?? false,
	};
}

export function createSettingsDraft(
	settings: Settings,
	explicitOrganizationEnabled: boolean,
): SettingsDraft {
	return {
		...createSyncDraft(settings),
		...createAgentAndUpdateDraft(settings),
		...createAppearanceDraft(settings),
		...createEditorTypographyDraft(settings),
		...createVaultContentDraft(settings),
		autoAdvanceInboxAfterOrganize:
			settings.auto_advance_inbox_after_organize ?? false,
		explicitOrganization: explicitOrganizationEnabled,
	};
}

function resolveSettingsDraftThemeMode(
	themeMode: Settings["theme_mode"],
): ThemeMode {
	if (themeMode) return themeMode;
	if (typeof window === "undefined") return DEFAULT_THEME_MODE;
	return readStoredThemeMode(window.localStorage) ?? DEFAULT_THEME_MODE;
}

function resolveTelemetryConsent(
	settings: Settings,
	draft: SettingsDraft,
): boolean | null {
	if (draft.crashReporting || draft.analytics) return true;
	return settings.telemetry_consent === null ? null : false;
}

function resolveAnonymousId(
	settings: Settings,
	draft: SettingsDraft,
): string | null {
	if (draft.crashReporting || draft.analytics) {
		return settings.anonymous_id ?? crypto.randomUUID();
	}

	return settings.anonymous_id;
}

export function buildSettingsFromDraft(
	settings: Settings,
	draft: SettingsDraft,
): Settings {
	const nextSettings = {
		auto_pull_interval_minutes: draft.pullInterval,
		git_enabled: draft.gitFeaturesEnabled,
		git_provider: draft.gitProvider === "native" ? null : draft.gitProvider,
		git_wsl_distro: draft.gitProvider === "wsl" ? draft.gitWslDistro : null,
		autogit_enabled: draft.autoGitEnabled,
		autogit_use_ai_commit_messages: draft.autoGitAiCommitMessagesEnabled,
		autogit_idle_threshold_seconds: draft.autoGitIdleThresholdSeconds,
		autogit_inactive_threshold_seconds: draft.autoGitInactiveThresholdSeconds,
		auto_advance_inbox_after_organize: draft.autoAdvanceInboxAfterOrganize,
		telemetry_consent: resolveTelemetryConsent(settings, draft),
		crash_reporting_enabled: draft.crashReporting,
		analytics_enabled: draft.analytics,
		anonymous_id: resolveAnonymousId(settings, draft),
		release_channel: serializeReleaseChannel(draft.releaseChannel),
		automatic_update_checks_enabled: draft.automaticUpdateChecksEnabled
			? null
			: false,
		theme_mode: draft.themeMode,
		ui_language: serializeUiLanguagePreference(draft.uiLanguage),
		date_display_format: draft.dateDisplayFormat,
		first_day_of_week: draft.firstDayOfWeek,
		always_show_scrollbars: draft.alwaysShowScrollbars,
		...buildTypographySettingsFromDraft(draft),
		editor_tab_indent_width: resolveEditorTabIndentWidth(
			draft.editorTabIndentWidth ?? DEFAULT_EDITOR_TAB_INDENT_WIDTH,
		),
		note_width_mode: draft.defaultNoteWidth,
		sidebar_type_pluralization_enabled: draft.sidebarTypePluralizationEnabled,
		initial_h1_auto_rename_enabled: draft.initialH1AutoRename,
		ai_features_enabled: draft.aiFeaturesEnabled,
		default_ai_agent: draft.defaultAiAgent,
		default_ai_target: draft.defaultAiTarget,
		ai_model_providers:
			draft.aiModelProviders.length > 0 ? draft.aiModelProviders : null,
		hide_gitignored_files: draft.hideGitignoredFiles,
		multi_workspace_enabled: draft.multiWorkspaceEnabled,
		mcp_allowed_roots:
			draft.mcpAllowedRoots.length > 0 ? draft.mcpAllowedRoots : null,
		export_folder: draft.exportFolder,
	};
	return settingsWithAllNotesFileVisibility(
		nextSettings,
		draft.allNotesFileVisibility,
	);
}

function buildTypographySettingsFromDraft(
	draft: SettingsDraft,
): Partial<
	Pick<
		Settings,
		| "editor_font_family"
		| "editor_font_size"
		| "code_block_font_family"
		| "code_block_font_size"
	>
> {
	const bodyTypography = {
		editor_font_family: serializeEditorFontFamily(
			draft.editorFontChoice,
			draft.editorCustomFont,
		),
		editor_font_size: serializeEditorFontSize(draft.editorFontSize),
	};
	if (!isTauri()) return bodyTypography;
	return {
		...bodyTypography,
		code_block_font_family: serializeEditorFontFamily(
			draft.codeBlockFontChoice,
			draft.codeBlockCustomFont,
		),
		code_block_font_size: serializeCodeBlockFontSize(draft.codeBlockFontSize),
	};
}

function normalizeSettingsGitProvider(
	value: Settings["git_provider"],
): GitProviderId {
	return value === "wsl" ? "wsl" : "native";
}

function sanitizePositiveInteger(
	value: number | null | undefined,
	fallback: number,
): number {
	if (value === null || value === undefined) return fallback;
	if (!Number.isFinite(value)) return fallback;
	if (value < 1) return fallback;
	return Math.round(value);
}

export function applyThemeModeSelection(value: ThemeMode): void {
	const matchMedia =
		typeof window !== "undefined" ? window.matchMedia?.bind(window) : undefined;
	if (typeof document !== "undefined")
		applyThemeSelectionToDocument(document, value, matchMedia);
	if (typeof window !== "undefined")
		writeStoredThemeMode(window.localStorage, value);
}
