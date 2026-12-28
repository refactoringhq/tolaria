import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AppLocale } from "../../lib/i18n";
import type { SyncStatus } from "../../types";
import { SidebarUtilities, SidebarUtilityRow } from "./SidebarChrome";

function renderSyncMenu(status: SyncStatus) {
	return render(
		<SidebarUtilities
			sync={{
				locale: "en" as AppLocale,
				count: 3,
				status,
				lastSyncTime: Date.now(),
				canViewGit: true,
				canSync: true,
				offline: false,
				conflictCount: 0,
				repositories: [],
				onRepositoryChange: vi.fn(),
				onViewChanges: vi.fn(),
				onSyncNow: vi.fn(),
				onManageConflicts: vi.fn(),
				onViewHistory: vi.fn(),
			}}
			onOpenSettings={vi.fn()}
			onContribute={vi.fn()}
			onDiscord={vi.fn()}
		/>,
		{ wrapper: TooltipProvider },
	);
}

describe("SidebarUtilities sync count", () => {
	it("shows the changed file count only while syncing", () => {
		const { rerender } = renderSyncMenu("syncing");
		expect(screen.getByTestId("sidebar-sync-count")).toHaveTextContent("3");

		rerender(
			<SidebarUtilities
				sync={{
					locale: "en" as AppLocale,
					count: 3,
					status: "synced",
					lastSyncTime: Date.now(),
					canViewGit: true,
					canSync: true,
					offline: false,
					conflictCount: 0,
					repositories: [],
					onRepositoryChange: vi.fn(),
					onViewChanges: vi.fn(),
					onSyncNow: vi.fn(),
					onManageConflicts: vi.fn(),
					onViewHistory: vi.fn(),
				}}
				onOpenSettings={vi.fn()}
				onContribute={vi.fn()}
				onDiscord={vi.fn()}
			/>,
		);
		expect(screen.queryByTestId("sidebar-sync-count")).not.toBeInTheDocument();
		expect(screen.getByTestId("sidebar-sync")).toHaveTextContent(/just now/i);
	});

	it("does not show a zero count after a no-change sync", () => {
		const { rerender } = renderSyncMenu("syncing");
		rerender(
			<SidebarUtilities
				sync={{
					locale: "en" as AppLocale,
					count: 0,
					status: "synced",
					lastSyncTime: Date.now(),
					canViewGit: true,
					canSync: true,
					offline: false,
					conflictCount: 0,
					repositories: [],
					onRepositoryChange: vi.fn(),
					onViewChanges: vi.fn(),
					onSyncNow: vi.fn(),
					onManageConflicts: vi.fn(),
					onViewHistory: vi.fn(),
				}}
				onOpenSettings={vi.fn()}
				onContribute={vi.fn()}
				onDiscord={vi.fn()}
			/>,
		);
		expect(screen.queryByTestId("sidebar-sync-count")).not.toBeInTheDocument();
	});
});

describe("SidebarUtilityRow", () => {
	it("names its floating buttons and calls what was pressed", async () => {
		const actions = { onOpenSettings: vi.fn(), onContribute: vi.fn(), onDiscord: vi.fn() };
		render(<SidebarUtilityRow {...actions} locale="en" leading={<span>First</span>} />, { wrapper: TooltipProvider });
		expect(screen.getByTestId("sidebar-utilities")).toHaveTextContent("First");

		for (const [name, run] of [
			["Open settings", actions.onOpenSettings],
			["Contribute to Tolaria", actions.onContribute],
			["Join the Tolaria Discord", actions.onDiscord],
		] as const) {
			const button = screen.getByRole("button", { name });
			fireEvent.focus(button);
			expect(await screen.findByRole("tooltip")).toHaveTextContent(name);
			fireEvent.blur(button);
			fireEvent.click(button);
			expect(run).toHaveBeenCalledTimes(1);
		}
	});
});
