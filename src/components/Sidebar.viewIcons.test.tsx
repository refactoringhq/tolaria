import { RocketIcon } from "@phosphor-icons/react";
import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SidebarSelection, ViewFile } from "../types";
import { renderSidebar } from "./Sidebar.testUtils";

const rocketView: ViewFile = {
	filename: "active-projects.yml",
	definition: {
		name: "Active Projects",
		icon: "rocket",
		color: "pink",
		sort: null,
		filters: { all: [{ field: "type", op: "equals", value: "Project" }] },
	},
};

const funnelView: ViewFile = {
	filename: "all-topics.yml",
	definition: {
		name: "All Topics",
		icon: null,
		color: "blue",
		sort: null,
		filters: { all: [{ field: "type", op: "equals", value: "Topic" }] },
	},
};

const rocketSelection: SidebarSelection = {
	kind: "view",
	filename: rocketView.filename,
};
const inboxSelection: SidebarSelection = { kind: "filter", filter: "inbox" };

function pathData(icon: Element) {
	return Array.from(icon.querySelectorAll("path"), (path) =>
		path.getAttribute("d"),
	);
}

function rocketPaths(weight: "fill" | "regular") {
	const { container, unmount } = render(<RocketIcon weight={weight} />);
	const paths = pathData(container.querySelector("svg") ?? container);
	unmount();
	return paths;
}

function iconIn(row: HTMLElement) {
	const icon = row.querySelector("svg");
	if (!icon) throw new Error("row has no icon");
	return icon;
}

async function expectRocket(row: HTMLElement, weight: "fill" | "regular") {
	const expected = rocketPaths(weight);
	await waitFor(() => expect(pathData(iconIn(row))).toEqual(expected));
	expect(iconIn(row)).toHaveStyle({ color: "var(--accent-pink)" });
}

function viewRow(name: RegExp) {
	return screen.getByRole("button", { name });
}

function pinnedRow() {
	return within(screen.getByTestId("pinned-view-slot")).getByRole("button", {
		name: /Active Projects/,
	});
}

describe("Sidebar view row icons (TOL-533)", () => {
	it("fills the active view icon and keeps its color", async () => {
		renderSidebar({
			views: [rocketView, funnelView],
			selection: rocketSelection,
		});

		await expectRocket(viewRow(/^Active Projects/), "fill");
	});

	it("keeps inactive view icons outlined in their own color", async () => {
		renderSidebar({
			views: [rocketView, funnelView],
			selection: inboxSelection,
		});

		await expectRocket(viewRow(/^Active Projects/), "regular");
		expect(iconIn(viewRow(/^All Topics/))).toHaveStyle({
			color: "var(--accent-blue)",
		});
	});

	it("fills a pinned view icon in its color while it is active", async () => {
		renderSidebar({
			views: [rocketView, funnelView],
			pinnedView: rocketView,
			selection: rocketSelection,
		});

		await expectRocket(pinnedRow(), "fill");
	});

	it("keeps a pinned view icon filled in its color while another row is active", async () => {
		renderSidebar({
			views: [rocketView, funnelView],
			pinnedView: rocketView,
			selection: inboxSelection,
		});

		await expectRocket(pinnedRow(), "fill");
	});

	it("colors the default funnel of a pinned view", () => {
		renderSidebar({
			views: [rocketView, funnelView],
			pinnedView: funnelView,
			selection: inboxSelection,
		});

		const row = within(screen.getByTestId("pinned-view-slot")).getByRole(
			"button",
			{ name: /All Topics/ },
		);
		expect(iconIn(row)).toHaveStyle({ color: "var(--accent-blue)" });
	});
});
