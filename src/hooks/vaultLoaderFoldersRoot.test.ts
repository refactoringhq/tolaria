import { beforeEach, describe, expect, it, vi } from "vitest";
import { createVaultBackend } from "../lib/vaultBackend";
import {
	loadMountedVaultFolders,
	loadVaultChrome,
} from "./vaultLoaderCommands";

vi.mock("../lib/vaultBackend", () => ({
	createVaultBackend: vi.fn(),
}));

vi.mock("../mock-tauri", () => ({
	isTauri: () => true,
	mockInvoke: vi.fn(),
}));

describe("loadVaultChrome folder roots", () => {
	const listFolders = vi.fn();
	const listViews = vi.fn();

	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(createVaultBackend).mockReturnValue({
			chrome: { listFolders, listViews },
		} as never);
		listViews.mockResolvedValue([]);
	});

	it("attaches the active vault root to every nested folder", async () => {
		listFolders.mockResolvedValue([
			{
				name: "parent",
				path: "parent",
				children: [{ name: "child", path: "parent/child", children: [] }],
			},
		]);

		const result = await loadVaultChrome({ vaultPath: "/vault" });

		expect(result.folders).toEqual([
			{
				name: "vault",
				path: "",
				rootPath: "/vault",
				children: [
					{
						name: "parent",
						path: "parent",
						rootPath: "/vault",
						children: [
							{
								name: "child",
								path: "parent/child",
								rootPath: "/vault",
								children: [],
							},
						],
					},
				],
			},
		]);
	});

	it("keeps the active vault root when desktop folders reload", async () => {
		listFolders.mockResolvedValue([
			{ name: "Work", path: "Work", children: [] },
		]);

		const folders = await loadMountedVaultFolders({
			vaultPath: "/vault",
			vaults: [
				{ label: "vault", path: "/vault", mounted: true, available: true },
			],
		});

		expect(folders).toEqual([
			{
				name: "vault",
				path: "",
				rootPath: "/vault",
				children: [
					{ name: "Work", path: "Work", rootPath: "/vault", children: [] },
				],
			},
		]);
	});
});
