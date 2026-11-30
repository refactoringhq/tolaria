import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VaultMenuList } from "./VaultMenuList";

describe("VaultMenuList", () => {
	it.each([
		["Windows", "C:\\Users\\me\\Documents\\My Vault"],
		["POSIX", "/Users/me/Documents/My Vault"],
	])(
		"shows the final folder name for an absolute %s saved label",
		(_platform, path) => {
			render(
				<VaultMenuList
					canRemove
					defaultPath="/other/vault"
					disableMountToggleForPath={() => false}
					locale="en"
					multiWorkspaceEnabled={false}
					onMountedChange={vi.fn()}
					onRemoveVault={vi.fn()}
					onSelectVault={vi.fn()}
					setVaultPendingRemoval={vi.fn()}
					vaults={[{ label: path, path }]}
				/>,
				{ wrapper: TooltipProvider },
			);

			expect(screen.getByText("My Vault")).toBeInTheDocument();
			expect(
				screen.getByRole("button", { name: "Remove My Vault from list" }),
			).toBeInTheDocument();
			expect(
				screen.getByRole("button", { name: "Open My Vault in a new window" }),
			).toBeInTheDocument();
		},
	);
});
