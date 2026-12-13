import { describe, expect, it } from "vitest";
import { loadVaultList, saveVaultList } from "./vaultListStore";

describe("vaultListStore AI access", () => {
	it("round-trips off and isolated vaults and leaves shared vaults implicit", async () => {
		await saveVaultList(
			[
				{ label: "Work", path: "/vaults/work" },
				{ label: "Personal", path: "/vaults/personal", aiAccess: "off" },
				{ label: "Research", path: "/vaults/research", aiAccess: "isolated" },
				{ label: "Archive", path: "/vaults/archive", aiAccess: "shared" },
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
		expect(
			vaults.find((vault) => vault.path === "/vaults/research")?.aiAccess,
		).toBe("isolated");
		expect(
			vaults.find((vault) => vault.path === "/vaults/archive")?.aiAccess,
		).toBeUndefined();
	});
});
