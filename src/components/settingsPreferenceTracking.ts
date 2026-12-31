import { areAiFeaturesEnabled } from "../lib/aiFeatures";
import { areAutomaticUpdateChecksEnabled } from "../lib/automaticUpdateChecks";
import {
	DEFAULT_CODE_BLOCK_FONT_SIZE,
	type EditorFontChoice,
	editorFontChoice,
	normalizeEditorFontFamily,
	resolveEditorFontSize,
	serializeEditorFontFamily,
} from "../lib/editorTypography";
import { areGitFeaturesEnabled } from "../lib/gitSettings";
import {
	trackAiFeaturesEnabledChanged,
	trackDateDisplayFormatChanged,
	trackDefaultNoteWidthChanged,
	trackGitFeaturesEnabledChanged,
	trackSidebarTypePluralizationChanged,
} from "../lib/productAnalytics";
import { isAlwaysShowScrollbarsEnabled } from "../lib/scrollbarVisibility";
import { trackEvent } from "../lib/telemetry";
import { isTauri } from "../mock-tauri";
import type { FirstDayOfWeek, NoteWidthMode, Settings } from "../types";
import {
	type DateDisplayFormat,
	DEFAULT_DATE_DISPLAY_FORMAT,
	normalizeDateDisplayFormat,
} from "../utils/dateDisplay";
import {
	DEFAULT_NOTE_WIDTH_MODE,
	normalizeNoteWidthMode,
} from "../utils/noteWidth";

export interface SettingsPreferenceDraft {
	analytics: boolean;
	alwaysShowScrollbars: boolean;
	editorCustomFont: string;
	editorFontChoice: EditorFontChoice;
	editorFontSize: number;
	editorTabIndentWidth: number;
	codeBlockFontChoice: EditorFontChoice;
	codeBlockCustomFont: string;
	codeBlockFontSize: number;
	aiFeaturesEnabled: boolean;
	autoGitAiCommitMessagesEnabled: boolean;
	automaticUpdateChecksEnabled: boolean;
	dateDisplayFormat: DateDisplayFormat;
	firstDayOfWeek: FirstDayOfWeek;
	defaultNoteWidth: NoteWidthMode;
	gitFeaturesEnabled: boolean;
	multiWorkspaceEnabled: boolean;
	mcpAllowedRoots: string[];
	exportFolder: string | null;
	sidebarTypePluralizationEnabled: boolean;
}

function numericFlag(value: boolean): number {
	return value ? 1 : 0;
}

function trackPreferenceChange<Value>(
	previous: Value,
	next: Value,
	trackChange: (value: Value) => void,
): void {
	if (previous !== next) trackChange(next);
}

function trackEnabledPreferenceChange(
	previous: boolean,
	next: boolean,
	eventName: string,
): void {
	trackPreferenceChange(previous, next, (enabled) => {
		trackEvent(eventName, { enabled: numericFlag(enabled) });
	});
}

/** Reports the font kind only, never a typed font name. */
function trackEditorTypographyChanges(
	settings: Settings,
	draft: SettingsPreferenceDraft,
): void {
	trackPreferenceChange(
		normalizeEditorFontFamily(settings.editor_font_family),
		serializeEditorFontFamily(draft.editorFontChoice, draft.editorCustomFont),
		(fontFamily) =>
			trackEvent("editor_font_changed", { font: editorFontChoice(fontFamily) }),
	);
	trackPreferenceChange(
		resolveEditorFontSize(settings.editor_font_size),
		draft.editorFontSize,
		(size) => trackEvent("editor_font_size_changed", { size }),
	);
	if (isTauri()) {
		trackPreferenceChange(
			normalizeEditorFontFamily(settings.code_block_font_family),
			serializeEditorFontFamily(
				draft.codeBlockFontChoice,
				draft.codeBlockCustomFont,
			),
			(fontFamily) =>
				trackEvent("code_block_font_changed", {
					font: editorFontChoice(fontFamily),
				}),
		);
		trackPreferenceChange(
			settings.code_block_font_size ?? DEFAULT_CODE_BLOCK_FONT_SIZE,
			draft.codeBlockFontSize,
			(size) => trackEvent("code_block_font_size_changed", { size }),
		);
	}
	trackPreferenceChange(
		settings.editor_tab_indent_width ?? 4,
		draft.editorTabIndentWidth,
		(width) => trackEvent("editor_tab_indent_width_changed", { width }),
	);
}

export function trackTelemetryConsentChange(
	previousAnalytics: boolean,
	nextAnalytics: boolean,
): void {
	if (!previousAnalytics && nextAnalytics) trackEvent("telemetry_opted_in");
	if (previousAnalytics && !nextAnalytics) trackEvent("telemetry_opted_out");
}

function trackFeaturePreferenceChanges(
	settings: Settings,
	draft: SettingsPreferenceDraft,
): void {
	trackPreferenceChange(
		areAiFeaturesEnabled(settings),
		draft.aiFeaturesEnabled,
		trackAiFeaturesEnabledChanged,
	);
	trackPreferenceChange(
		areGitFeaturesEnabled(settings),
		draft.gitFeaturesEnabled,
		trackGitFeaturesEnabledChanged,
	);
	trackEnabledPreferenceChange(
		settings.autogit_use_ai_commit_messages === true,
		draft.autoGitAiCommitMessagesEnabled,
		"autogit_ai_commit_messages_changed",
	);
	trackEnabledPreferenceChange(
		areAutomaticUpdateChecksEnabled(settings),
		draft.automaticUpdateChecksEnabled,
		"automatic_update_checks_changed",
	);
	trackEnabledPreferenceChange(
		settings.multi_workspace_enabled === true,
		draft.multiWorkspaceEnabled,
		"multi_workspace_mode_changed",
	);
	trackMcpAllowedRootsChange(settings, draft);
	trackExportFolderChange(settings, draft);
}

/** Reports how many roots are set, never the folder paths. */
function trackMcpAllowedRootsChange(
	settings: Settings,
	draft: SettingsPreferenceDraft,
): void {
	trackPreferenceChange(
		(settings.mcp_allowed_roots ?? []).join("\n"),
		draft.mcpAllowedRoots.join("\n"),
		() =>
			trackEvent("mcp_allowed_roots_changed", {
				root_count: draft.mcpAllowedRoots.length,
			}),
	);
}

/** Reports only whether a folder other than Downloads is set, never the path. */
function trackExportFolderChange(
	settings: Settings,
	draft: SettingsPreferenceDraft,
): void {
	trackPreferenceChange(
		settings.export_folder ?? null,
		draft.exportFolder,
		(folder) =>
			trackEvent("export_folder_changed", {
				custom_folder: numericFlag(folder !== null),
			}),
	);
}

export function trackSettingsPreferenceChanges(
	settings: Settings,
	draft: SettingsPreferenceDraft,
): void {
	trackFeaturePreferenceChanges(settings, draft);
	trackPreferenceChange(
		normalizeDateDisplayFormat(settings.date_display_format) ??
			DEFAULT_DATE_DISPLAY_FORMAT,
		draft.dateDisplayFormat,
		trackDateDisplayFormatChanged,
	);
	trackPreferenceChange(
		settings.first_day_of_week === "monday" ? "monday" : "sunday",
		draft.firstDayOfWeek,
		(firstDayOfWeek) =>
			trackEvent("first_day_of_week_changed", {
				first_day_of_week: firstDayOfWeek,
			}),
	);
	trackPreferenceChange(
		normalizeNoteWidthMode(settings.note_width_mode) ?? DEFAULT_NOTE_WIDTH_MODE,
		draft.defaultNoteWidth,
		trackDefaultNoteWidthChanged,
	);
	trackPreferenceChange(
		settings.sidebar_type_pluralization_enabled ?? true,
		draft.sidebarTypePluralizationEnabled,
		trackSidebarTypePluralizationChanged,
	);
	trackEnabledPreferenceChange(
		isAlwaysShowScrollbarsEnabled(settings.always_show_scrollbars),
		draft.alwaysShowScrollbars,
		"always_show_scrollbars_changed",
	);
	trackEditorTypographyChanges(settings, draft);
}
