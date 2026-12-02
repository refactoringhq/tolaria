import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VaultMenu } from "./VaultMenu";

describe("VaultMenu sidebar popover", () => {
	afterEach(() => vi.unstubAllGlobals());

	function usePlatform(userAgent: string) {
		vi.stubGlobal(
			"navigator",
			Object.create(navigator, {
				userAgent: { configurable: true, value: userAgent },
			}),
		);
	}

	function renderSidebarVaultMenu() {
		render(
			<TooltipProvider>
				<VaultMenu
					sidebar
					vaultPath="/vault/main"
					vaults={[{ label: "Main Vault", path: "/vault/main", mounted: true }]}
					onSwitchVault={() => {}}
				/>
			</TooltipProvider>,
		);
	}

	it("does not lock the workspace when opened on Windows", () => {
		usePlatform("Windows NT 10.0; Win64; x64");
		renderSidebarVaultMenu();
		const bodyPointerEvents = document.body.style.pointerEvents;
		fireEvent.click(screen.getByTestId("status-vault-trigger"));

		expect(screen.getByTestId("vault-menu-popover")).toBeInTheDocument();
		expect(document.body.style.pointerEvents).toBe(bodyPointerEvents);
	});

	it("keeps modal behavior on macOS", () => {
		usePlatform("Macintosh; Intel Mac OS X 10_15_7");
		renderSidebarVaultMenu();
		fireEvent.click(screen.getByTestId("status-vault-trigger"));

		expect(document.body.style.pointerEvents).toBe("none");
	});
});
