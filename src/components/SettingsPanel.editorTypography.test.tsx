import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Settings } from "../types";
import { SettingsPanel } from "./SettingsPanel";

const { trackEventMock } = vi.hoisted(() => ({ trackEventMock: vi.fn() }));

vi.mock("../lib/telemetry", () => ({
	trackEvent: trackEventMock,
	isAlphaBuild: () => false,
	isFeatureEnabled: () => false,
}));

const emptySettings: Settings = {
	auto_pull_interval_minutes: null,
	telemetry_consent: null,
	crash_reporting_enabled: null,
	analytics_enabled: null,
	anonymous_id: null,
	release_channel: null,
};

function installPointerCapturePolyfill() {
	HTMLElement.prototype.hasPointerCapture ??= () => false;
	HTMLElement.prototype.setPointerCapture ??= () => {};
	HTMLElement.prototype.releasePointerCapture ??= () => {};
}

function renderSettings(settings: Settings) {
	const onSave = vi.fn();
	render(
		<SettingsPanel
			open={true}
			settings={settings}
			onSave={onSave}
			onClose={vi.fn()}
		/>,
	);
	return onSave;
}

function chooseOption(testId: string, name: string) {
	fireEvent.pointerDown(screen.getByTestId(testId), {
		button: 0,
		pointerType: "mouse",
	});
	fireEvent.click(screen.getByRole("option", { name }));
}

describe("SettingsPanel editor font and size", () => {
	beforeEach(() => {
		vi.stubGlobal("isTauri", true);
		installPointerCapturePolyfill();
		trackEventMock.mockClear();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("shows both settings in Appearance with the default font and size", () => {
		renderSettings(emptySettings);

		const appearance = document.getElementById("settings-section-appearance");
		expect(appearance).toContainElement(
			screen.getByTestId("settings-editor-font"),
		);
		expect(appearance).toContainElement(
			screen.getByTestId("settings-editor-font-size"),
		);
		expect(appearance).toContainElement(
			screen.getByTestId("settings-code-block-font"),
		);
		expect(appearance).toContainElement(
			screen.getByTestId("settings-code-block-font-size"),
		);
		expect(appearance).toContainElement(
			screen.getByTestId("settings-editor-tab-indent-width"),
		);
		expect(screen.getByTestId("settings-editor-font")).toHaveAttribute(
			"data-value",
			"default",
		);
		expect(screen.getByTestId("settings-editor-font-size")).toHaveAttribute(
			"data-value",
			"15",
		);
		expect(screen.getByTestId("settings-code-block-font")).toHaveAttribute(
			"data-value",
			"default",
		);
		expect(screen.getByTestId("settings-code-block-font-size")).toHaveAttribute(
			"data-value",
			"14",
		);
		expect(
			screen.getByTestId("settings-editor-tab-indent-width"),
		).toHaveAttribute("data-value", "4");
		expect(
			screen.queryByTestId("settings-editor-custom-font"),
		).not.toBeInTheDocument();
	});

	it("keeps code block controls out of the web Settings panel", () => {
		vi.stubGlobal("isTauri", false);
		renderSettings(emptySettings);

		expect(screen.getByTestId("settings-editor-font")).toBeInTheDocument();
		expect(
			screen.queryByTestId("settings-code-block-font"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByTestId("settings-code-block-font-size"),
		).not.toBeInTheDocument();
	});

	it("saves code block typography independently from body typography", () => {
		const onSave = renderSettings(emptySettings);

		chooseOption("settings-editor-font", "Serif");
		chooseOption("settings-editor-font-size", "18 px");
		chooseOption("settings-code-block-font", "Serif");
		chooseOption("settings-code-block-font-size", "15 px");
		fireEvent.click(screen.getByTestId("settings-save"));

		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({
				editor_font_family: "serif",
				editor_font_size: 18,
				code_block_font_family: "serif",
				code_block_font_size: 15,
			}),
		);
		expect(trackEventMock).toHaveBeenCalledWith("code_block_font_changed", {
			font: "serif",
		});
		expect(trackEventMock).toHaveBeenCalledWith(
			"code_block_font_size_changed",
			{
				size: 15,
			},
		);
	});

	it("saves the chosen tab indent width", () => {
		const onSave = renderSettings(emptySettings);

		chooseOption("settings-editor-tab-indent-width", "2 spaces");
		fireEvent.click(screen.getByTestId("settings-save"));

		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({ editor_tab_indent_width: 2 }),
		);
		expect(trackEventMock).toHaveBeenCalledWith(
			"editor_tab_indent_width_changed",
			{ width: 2 },
		);
	});

	it("saves a preset font and a new size, and tracks both without font names", () => {
		const onSave = renderSettings(emptySettings);

		chooseOption("settings-editor-font", "Serif");
		chooseOption("settings-editor-font-size", "18 px");
		fireEvent.click(screen.getByTestId("settings-save"));

		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({
				editor_font_family: "serif",
				editor_font_size: 18,
			}),
		);
		expect(trackEventMock).toHaveBeenCalledWith("editor_font_changed", {
			font: "serif",
		});
		expect(trackEventMock).toHaveBeenCalledWith("editor_font_size_changed", {
			size: 18,
		});
	});

	it("saves a custom installed font typed by name", () => {
		const onSave = renderSettings(emptySettings);

		chooseOption("settings-editor-font", "Custom…");
		fireEvent.change(screen.getByTestId("settings-editor-custom-font"), {
			target: { value: " Georgia " },
		});
		fireEvent.click(screen.getByTestId("settings-save"));

		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({
				editor_font_family: "Georgia",
				editor_font_size: null,
			}),
		);
		expect(trackEventMock).toHaveBeenCalledWith("editor_font_changed", {
			font: "custom",
		});
	});

	it("shows saved choices and resets them to the defaults", () => {
		const onSave = renderSettings({
			...emptySettings,
			editor_font_family: "Georgia",
			editor_font_size: 19,
		});

		expect(screen.getByTestId("settings-editor-font")).toHaveAttribute(
			"data-value",
			"custom",
		);
		expect(screen.getByTestId("settings-editor-custom-font")).toHaveValue(
			"Georgia",
		);
		expect(screen.getByTestId("settings-editor-font-size")).toHaveAttribute(
			"data-value",
			"19",
		);

		chooseOption("settings-editor-font", "Default (Inter)");
		chooseOption("settings-editor-font-size", "15 px");
		fireEvent.click(screen.getByTestId("settings-save"));

		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({
				editor_font_family: null,
				editor_font_size: null,
			}),
		);
		expect(trackEventMock).toHaveBeenCalledWith("editor_font_changed", {
			font: "default",
		});
	});
});
