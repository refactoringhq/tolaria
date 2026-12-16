import { describe, expect, it, vi } from "vitest";
import type { Settings } from "../types";
import {
	buildSettingsFromDraft,
	createSettingsDraft,
	createSettingsDraftSetters,
} from "./settingsPanelModel";

const settings = {
	auto_pull_interval_minutes: 10,
	theme_mode: "dark",
	analytics_enabled: true,
} as Settings;

describe("createSettingsDraftSetters", () => {
	it("creates one setter per draft field that updates that field", () => {
		const draft = createSettingsDraft(settings, false);
		const updateDraft = vi.fn();
		const setters = createSettingsDraftSetters(draft, updateDraft);

		expect(Object.keys(setters)).toHaveLength(Object.keys(draft).length);

		setters.setPullInterval(15);
		setters.setInitialH1AutoRename(false);
		setters.setAutoGitAiCommitMessagesEnabled(true);
		setters.setExplicitOrganization(true);

		expect(updateDraft.mock.calls).toEqual([
			["pullInterval", 15],
			["initialH1AutoRename", false],
			["autoGitAiCommitMessagesEnabled", true],
			["explicitOrganization", true],
		]);
	});

	it("does not save code block typography from the web Settings panel", () => {
		vi.stubGlobal("isTauri", false);
		const draft = createSettingsDraft(settings, false);

		const saved = buildSettingsFromDraft(settings, draft);

		expect(saved).not.toHaveProperty("code_block_font_family");
		expect(saved).not.toHaveProperty("code_block_font_size");
		vi.unstubAllGlobals();
	});
});

describe("first day of the week preference", () => {
	it("defaults to Sunday and preserves the selected day when saving settings", () => {
		const initialDraft = createSettingsDraft(settings, false);
		expect(initialDraft.firstDayOfWeek).toBe("sunday");

		const saved = buildSettingsFromDraft(settings, {
			...initialDraft,
			firstDayOfWeek: "monday",
		});

		expect(saved.first_day_of_week).toBe("monday");
		expect(saved.date_display_format).toBe("friendly");
	});
});
