import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Settings } from "../types";
import { useSettings } from "./useSettings";

const store = vi.hoisted(() => ({ settings: {} as Partial<Settings> }));

vi.mock("../mock-tauri", () => ({
	isTauri: () => false,
	mockInvoke: (cmd: string) =>
		Promise.resolve(cmd === "get_settings" ? { ...store.settings } : null),
}));

async function loadedExportFolder(exportFolder: string) {
	store.settings = { export_folder: exportFolder };
	const { result } = renderHook(() => useSettings());
	await waitFor(() => expect(result.current.loaded).toBe(true));
	return result.current.settings.export_folder;
}

describe("useSettings: export folder", () => {
	it("trims the folder the user set", async () => {
		expect(await loadedExportFolder(" /Users/luca/Export Test ")).toBe(
			"/Users/luca/Export Test",
		);
	});

	it("treats a blank folder as Downloads", async () => {
		expect(await loadedExportFolder("   ")).toBeNull();
	});
});
