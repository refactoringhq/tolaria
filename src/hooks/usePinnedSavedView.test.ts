import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_ENTRIES } from "../mock-tauri/mock-entries";
import type { ViewFile } from "../types";
import { usePinnedSavedView } from "./usePinnedSavedView";

const projectView: ViewFile = {
	filename: "projects.yml",
	definition: {
		name: "Projects",
		icon: null,
		color: null,
		sort: null,
		filters: { all: [{ field: "type", op: "equals", value: "Project" }] },
	},
};

function requireEntry(
	predicate: (entry: (typeof MOCK_ENTRIES)[number]) => boolean,
) {
	const entry = MOCK_ENTRIES.find(predicate);
	if (!entry) throw new Error("Expected matching mock note");
	return entry;
}

describe("usePinnedSavedView", () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		localStorage.clear();
	});

	it("persists one pin per vault and scopes entries with the saved view filters", () => {
		const project = requireEntry((entry) => entry.isA === "Project");
		const topic = requireEntry(
			(entry) => entry.isA !== "Project" && !entry.archived,
		);
		const { result, rerender } = renderHook(
			({ vaultPath }) =>
				usePinnedSavedView(vaultPath, [projectView], [project, topic]),
			{
				initialProps: { vaultPath: "/first-vault" },
			},
		);

		act(() => result.current.pinView(projectView.filename));
		expect(result.current.scopedEntries).toEqual([project]);
		expect(result.current.creationType).toBe("Project");
		expect(result.current.creationProperties).toEqual({});
		expect(JSON.parse(localStorage.getItem("tolaria:pinned-saved-view:/first-vault") ?? "null")).toEqual({
			filename: "projects.yml",
			rootPath: "/first-vault",
		});

		rerender({ vaultPath: "/second-vault" });
		expect(result.current.pinnedView).toBeNull();
		expect(result.current.scopedEntries).toEqual([project, topic]);

		rerender({ vaultPath: "/first-vault" });
		expect(result.current.pinnedView).toEqual(projectView);
		act(() => result.current.unpinView());
		expect(result.current.scopedEntries).toEqual([project, topic]);
	});

	it("keeps pinning usable when local storage writes fail", () => {
		const { result } = renderHook(() => usePinnedSavedView("/vault", [projectView], []));
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new DOMException("Storage is unavailable", "SecurityError");
		});

		expect(() => act(() => result.current.pinView(projectView.filename))).not.toThrow();
		expect(result.current.pinnedView).toEqual(projectView);
	});

	it("keeps unpinning usable when local storage removal fails", () => {
		localStorage.setItem("tolaria:pinned-saved-view:/vault", projectView.filename);
		const { result } = renderHook(() => usePinnedSavedView("/vault", [projectView], []));
		vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
			throw new DOMException("Storage is unavailable", "SecurityError");
		});

		expect(result.current.pinnedView).toEqual(projectView);
		expect(() => act(() => result.current.unpinView())).not.toThrow();
		expect(result.current.pinnedView).toBeNull();
	});

	it("renders with no pin when local storage reads fail", () => {
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new DOMException("Storage is unavailable", "SecurityError");
		});

		const { result } = renderHook(() => usePinnedSavedView("/vault", [projectView], []));
		expect(result.current.pinnedView).toBeNull();
	});

	it("resolves a persisted pin by workspace root when mounted workspaces share a filename", () => {
		const project = requireEntry((entry) => entry.isA === "Project");
		const topic = requireEntry((entry) => entry.isA !== "Project" && !entry.archived);
		const personalView: ViewFile = {
			...projectView,
			rootPath: "/personal",
		};
		const teamView: ViewFile = {
			...projectView,
			rootPath: "/team",
			definition: {
				...projectView.definition,
				name: "Team notes",
				filters: { all: [{ field: "type", op: "equals", value: topic.isA }] },
			},
		};
		const { result, rerender, unmount } = renderHook(
			({ views }) => usePinnedSavedView("/personal", views, [project, topic]),
			{ initialProps: { views: [personalView, teamView] } },
		);

		act(() => result.current.pinView(teamView.filename, teamView.rootPath));
		expect(result.current.pinnedView).toEqual(teamView);
		expect(result.current.scopedEntries).toEqual([topic]);
		expect(JSON.parse(localStorage.getItem("tolaria:pinned-saved-view:/personal") ?? "null")).toEqual({
			filename: "projects.yml",
			rootPath: "/team",
		});

		rerender({ views: [teamView, personalView] });
		expect(result.current.pinnedView).toEqual(teamView);
		expect(result.current.scopedEntries).toEqual([topic]);

		unmount();
		const restored = renderHook(() =>
			usePinnedSavedView("/personal", [personalView, teamView], [project, topic]),
		);
		expect(restored.result.current.pinnedView).toEqual(teamView);
		expect(restored.result.current.scopedEntries).toEqual([topic]);
	});

	it("does not guess which workspace an ambiguous legacy filename pin meant", () => {
		localStorage.setItem("tolaria:pinned-saved-view:/personal", "projects.yml");
		const duplicateViews = [
			{ ...projectView, rootPath: "/personal" },
			{ ...projectView, rootPath: "/team" },
		];
		const { result } = renderHook(() => usePinnedSavedView("/personal", duplicateViews, []));

		expect(result.current.pinnedView).toBeNull();
	});

	it("applies creation filters that can be stored on a new note", () => {
		const view: ViewFile = {
			...projectView,
			filename: "community.yml",
			definition: {
				...projectView.definition,
				filters: { all: [
					{ field: "type", op: "equals", value: "Project" },
					{ field: "belongs_to", op: "contains", value: "Community" },
				] },
			},
		};
		const { result } = renderHook(() => usePinnedSavedView("/vault", [view], []));
		act(() => result.current.pinView(view.filename));
		expect(result.current.creationType).toBe("Project");
		expect(result.current.creationProperties).toEqual({ belongs_to: "[[Community]]" });
	});

	it("does not force creation dates to satisfy past-date filters", () => {
		const view: ViewFile = {
			...projectView,
			filename: "past-notes.yml",
			definition: {
				...projectView.definition,
				filters: { all: [{ field: "created", op: "before", value: "2020-01-01" }] },
			},
		};
		const { result } = renderHook(() => usePinnedSavedView("/vault", [view], []));
		act(() => result.current.pinView(view.filename));
		expect(result.current.creationProperties).toEqual({});
	});
});
