import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolvePlatformCapabilities } from "../lib/platformCapabilities";
import type { Settings } from "../types";
import { SettingsPanel } from "./SettingsPanel";

const { pickFolderMock, trackEventMock } = vi.hoisted(() => ({
	pickFolderMock: vi.fn(),
	trackEventMock: vi.fn(),
}));

vi.mock("../utils/vault-dialog", () => ({ pickFolder: pickFolderMock }));
vi.mock("../lib/telemetry", () => ({
	trackEvent: trackEventMock,
	isAlphaBuild: () => false,
	isFeatureEnabled: () => false,
}));

const baseSettings: Settings = {
	auto_pull_interval_minutes: null,
	telemetry_consent: null,
	crash_reporting_enabled: null,
	analytics_enabled: null,
	anonymous_id: null,
	release_channel: null,
};

function renderPanel(settings: Partial<Settings> = {}) {
	const onSave = vi.fn();
	render(
		<SettingsPanel
			open
			settings={{ ...baseSettings, ...settings }}
			onSave={onSave}
			onClose={vi.fn()}
		/>,
	);
	return { onSave };
}

function save() {
	fireEvent.click(screen.getByTestId("settings-save"));
}

describe("Settings: export folder", () => {
	beforeEach(() => {
		pickFolderMock.mockReset();
		trackEventMock.mockReset();
	});

	it("has its own Export section, saving to Downloads by default", () => {
		renderPanel();

		expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
		const row = screen.getByTestId("settings-export-folder");
		expect(row).toHaveTextContent("Export folder");
		expect(row).toHaveTextContent("Downloads");
		expect(
			screen.queryByTestId("settings-export-folder-reset"),
		).not.toBeInTheDocument();
	});

	it("saves a picked folder without sending the path to analytics", async () => {
		pickFolderMock.mockResolvedValue("/Users/luca/Export Test");
		const { onSave } = renderPanel();

		fireEvent.click(screen.getByTestId("settings-export-folder-change"));
		await waitFor(() =>
			expect(screen.getByText("/Users/luca/Export Test")).toBeInTheDocument(),
		);
		save();

		expect(pickFolderMock).toHaveBeenCalledWith(
			"Choose where Tolaria saves exports",
		);
		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({ export_folder: "/Users/luca/Export Test" }),
		);
		expect(trackEventMock).toHaveBeenCalledWith("export_folder_changed", {
			custom_folder: true,
		});
	});

	it("keeps the folder when the picker is cancelled", async () => {
		pickFolderMock.mockResolvedValue(null);
		const { onSave } = renderPanel({
			export_folder: "/Users/luca/Export Test",
		});

		fireEvent.click(screen.getByTestId("settings-export-folder-change"));
		await waitFor(() => expect(pickFolderMock).toHaveBeenCalled());
		save();

		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({ export_folder: "/Users/luca/Export Test" }),
		);
		expect(trackEventMock).not.toHaveBeenCalledWith(
			"export_folder_changed",
			expect.anything(),
		);
	});

	it("goes back to Downloads", () => {
		const { onSave } = renderPanel({
			export_folder: "/Users/luca/Export Test",
		});

		fireEvent.click(screen.getByTestId("settings-export-folder-reset"));
		expect(screen.getByTestId("settings-export-folder")).toHaveTextContent(
			"Downloads",
		);
		save();

		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({ export_folder: null }),
		);
		expect(trackEventMock).toHaveBeenCalledWith("export_folder_changed", {
			custom_folder: false,
		});
	});

	it("is not shown in the web app, which has no exporter", () => {
		render(
			<SettingsPanel
				open
				settings={baseSettings}
				onSave={vi.fn()}
				onClose={vi.fn()}
				platformCapabilities={resolvePlatformCapabilities("remote")}
			/>,
		);

		expect(
			screen.queryByTestId("settings-export-folder"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Export" }),
		).not.toBeInTheDocument();
	});
});
