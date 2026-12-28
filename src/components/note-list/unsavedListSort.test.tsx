import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SidebarSelection, VaultEntry, ViewFile } from "../../types";
import { useNoteListSort } from "./noteListHooks";

const PROJECTS: SidebarSelection = { kind: "sectionGroup", type: "Project" };
const DRAFTS: SidebarSelection = { kind: "view", filename: "drafts.yml" };
const NO_PATHS = { modifiedPathSet: new Set<string>(), modifiedSuffixes: [] };

function entry(title: string, more: Partial<VaultEntry> = {}): VaultEntry {
	return {
		path: `/vault/${title}.md`,
		filename: `${title}.md`,
		title,
		isA: "Project",
		archived: false,
		modifiedAt: 1,
		relationships: {},
		properties: {},
		...more,
	} as VaultEntry;
}

const TYPE = entry("Project", { isA: "Type", sort: "title:asc" });
const VIEWS = [
	{
		filename: "drafts.yml",
		definition: { name: "Drafts", filters: { all: [] } },
	},
] as unknown as ViewFile[];

function openList(
	selection: SidebarSelection,
	saving: { onUpdateTypeSort?: () => void } = {},
) {
	return renderHook(
		(shown: SidebarSelection) =>
			useNoteListSort({
				entries: [TYPE, entry("a"), entry("b")],
				views: VIEWS,
				selection: shown,
				...NO_PATHS,
				...saving,
				updateEntry: saving.onUpdateTypeSort ? vi.fn() : undefined,
			}),
		{ initialProps: selection },
	);
}

type List = ReturnType<typeof openList>["result"];

function shownSort(list: List) {
	return `${list.current.listSort}:${list.current.listDirection}`;
}

function choose(list: List, direction: "asc" | "desc") {
	act(() => list.current.handleSortChange("__list__", "created", direction));
}

describe("the order of a list that can't store it", () => {
	beforeEach(() => localStorage.clear());

	it("follows the choice in a type with an order of its own", () => {
		const { result } = openList(PROJECTS);
		expect(shownSort(result)).toBe("title:asc");

		choose(result, "desc");

		expect(shownSort(result)).toBe("created:desc");
	});

	it("follows the choice in a view, and leaves the other lists alone", () => {
		const { result, rerender } = openList(DRAFTS);
		choose(result, "asc");
		expect(shownSort(result)).toBe("created:asc");

		rerender(PROJECTS);
		expect(shownSort(result)).toBe("title:asc");

		rerender(DRAFTS);
		expect(shownSort(result)).toBe("created:asc");
	});

	it("is stored with the type where that is possible", () => {
		const onUpdateTypeSort = vi.fn();
		const { result } = openList(PROJECTS, { onUpdateTypeSort });

		choose(result, "desc");

		expect(onUpdateTypeSort).toHaveBeenCalledWith(
			TYPE.path,
			"sort",
			"created:desc",
		);
		expect(shownSort(result)).toBe("title:asc");
	});
});
