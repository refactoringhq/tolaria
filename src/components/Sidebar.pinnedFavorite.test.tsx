import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SidebarSelection, VaultEntry } from "../types";
import {
	buildSidebarEntry,
	mockEntries,
	renderSidebar,
} from "./Sidebar.testUtils";

const community: VaultEntry = buildSidebarEntry({
	path: "/vault/topic/community.md",
	filename: "community.md",
	title: "Community",
	isA: "Topic",
	favorite: true,
	favoriteIndex: 0,
});
const otherFavorite: VaultEntry = buildSidebarEntry({
	path: "/vault/note/outside.md",
	filename: "outside.md",
	title: "Outside Favorite",
	favorite: true,
	favoriteIndex: 1,
});
const allEntries = [...mockEntries, community, otherFavorite];
const allNotes: SidebarSelection = { kind: "filter", filter: "all" };

function favoritesSection() {
	const header = screen.getByText("FAVORITES");
	const section = header.closest("div[style]")?.parentElement;
	if (!section) throw new Error("Expected the Favorites section");
	return section;
}

describe("Sidebar pinned favorite", () => {
	it("offers a pin action in the right-click menu of a favorite", () => {
		const onPinFavorite = vi.fn();
		const onSelectFavorite = vi.fn();
		renderSidebar({
			entries: allEntries,
			selection: allNotes,
			onPinFavorite,
			onSelectFavorite,
		});

		fireEvent.contextMenu(screen.getByText("Community"));
		fireEvent.click(screen.getByRole("button", { name: "Pin favorite" }));

		expect(onPinFavorite).toHaveBeenCalledWith(community.path);
		expect(onSelectFavorite).toHaveBeenCalledWith(community);
		expect(
			screen.queryByTestId("sidebar-favorite-context-menu"),
		).not.toBeInTheDocument();
	});

	it("has no favorite menu when pinning is not available", () => {
		renderSidebar({ entries: allEntries });

		fireEvent.contextMenu(screen.getByText("Community"));

		expect(
			screen.queryByTestId("sidebar-favorite-context-menu"),
		).not.toBeInTheDocument();
	});

	it("shows the pinned favorite in the pinned row, like a pinned view, and hides All Notes", () => {
		const onUnpinView = vi.fn();
		const onSelectFavorite = vi.fn();
		renderSidebar({
			entries: [community],
			favoriteEntries: allEntries,
			pinnedFavorite: community,
			isPinnedView: true,
			inboxCount: 2,
			onUnpinView,
			onSelectFavorite,
		});

		const slot = screen.getByTestId("pinned-favorite-slot");
		expect(slot).toHaveStyle({ padding: "4px 6px" });
		const row = within(slot).getByRole("button", { name: /Community/ });
		expect(row.className).toBe(
			screen.getByRole("button", { name: /Inbox/ }).className,
		);
		expect(row).toHaveStyle({ padding: "6px 8px 6px 12px" });
		expect(row.querySelector("svg")?.getAttribute("style")).toContain(
			"var(--accent-",
		);
		expect(screen.queryByText("All Notes")).not.toBeInTheDocument();

		fireEvent.click(row);
		expect(onSelectFavorite).toHaveBeenCalledWith(community);

		fireEvent.click(screen.getByRole("button", { name: "Unpin favorite" }));
		expect(onUnpinView).toHaveBeenCalledOnce();
	});

	it("keeps every favorite pinnable while the sidebar is scoped", () => {
		renderSidebar({
			entries: [community],
			favoriteEntries: allEntries,
			pinnedFavorite: community,
			isPinnedView: true,
			onPinFavorite: vi.fn(),
		});

		expect(
			within(favoritesSection()).getByText("Outside Favorite"),
		).toBeInTheDocument();
		expect(
			within(favoritesSection()).getByText("Community"),
		).toBeInTheDocument();
	});
});
