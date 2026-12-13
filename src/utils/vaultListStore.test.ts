import { describe, expect, it } from "vitest";
import { loadVaultList, saveVaultList } from "./vaultListStore";

describe("vaultListStore AI access", () => {
	it("round-trips a vault whose AI access is off and leaves shared vaults implicit", async () => {
		await saveVaultList(
			[
				{ label: "Work", path: "/vaults/work" },
				{ label: "Personal", path: "/vaults/personal", aiAccess: "off" },
			],
			"/vaults/work",
		);

		const { vaults } = await loadVaultList();

		expect(
			vaults.find((vault) => vault.path === "/vaults/personal")?.aiAccess,
		).toBe("off");
		expect(
			vaults.find((vault) => vault.path === "/vaults/work")?.aiAccess,
		).toBeUndefined();
	});
});
