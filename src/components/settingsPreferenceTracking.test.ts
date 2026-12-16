import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Settings } from "../types";
import {
	type SettingsPreferenceDraft,
	trackSettingsPreferenceChanges,
} from "./settingsPreferenceTracking";

const { trackEventMock } = vi.hoisted(() => ({ trackEventMock: vi.fn() }));

vi.mock("../lib/telemetry", () => ({
	trackEvent: trackEventMock,
	isTauri: () => false,
}));

const settings: Settings = {
	first_day_of_week: "sunday",
};

const draft: SettingsPreferenceDraft = {
	analytics: false,
	alwaysShowScrollbars: false,
	editorCustomFont: "",
	editorFontChoice: "default",
	editorFontSize: 14,
	editorTabIndentWidth: 4,
	codeBlockFontChoice: "default",
	codeBlockCustomFont: "",
	codeBlockFontSize: 14,
	aiFeaturesEnabled: true,
	autoGitAiCommitMessagesEnabled: false,
	automaticUpdateChecksEnabled: true,
	dateDisplayFormat: "friendly",
	firstDayOfWeek: "monday",
	defaultNoteWidth: "normal",
	gitFeaturesEnabled: true,
	multiWorkspaceEnabled: false,
	mcpAllowedRoots: [],
	sidebarTypePluralizationEnabled: true,
};

beforeEach(() => {
	trackEventMock.mockClear();
});

describe("settings preference tracking", () => {
	it("reports the selected first weekday without other preference data", () => {
		trackSettingsPreferenceChanges(settings, draft);

		expect(trackEventMock).toHaveBeenCalledWith("first_day_of_week_changed", {
			first_day_of_week: "monday",
		});
	});
});
