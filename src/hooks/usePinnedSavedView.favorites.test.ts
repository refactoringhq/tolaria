import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_ENTRIES } from "../mock-tauri/mock-entries";
import type { VaultEntry, ViewFile } from "../types";
import { usePinnedSavedView } from "./usePinnedSavedView";

const trackEvent = vi.hoisted(() => vi.fn());
vi.mock("../lib/telemetry", () => ({ trackEvent }));

const STORAGE_KEY = "tolaria:pinned-saved-view:/vault";

function note(title: string, overrides: Partial<VaultEntry> = {}): VaultEntry {
	return {
		...MOCK_ENTRIES[0],
		path: `/vault/${title.toLowerCase()}.md`,
		filename: `${title.toLowerCase()}.md`,
		title,
		aliases: [],
		isA: "Note",
		relationships: {},
		favorite: false,
		archived: false,
		...overrides,
	};
}

const alice = note("Alice");
const roadmap = note("Roadmap");
const outside = note("Outside");
const community = note("Community", {
	favorite: true,
	relationships: { People: ["[[Alice]]"], "Belongs to": ["[[Roadmap]]"] },
});
const entries = [alice, roadmap, outside, community];

const projectView: ViewFile = {
	filename: "outside.yml",
	definition: {
		name: "Outside",
		icon: null,
		color: null,
		sort: null,
		filters: { all: [{ field: "title", op: "equals", value: "Outside" }] },
	},
};

describe("usePinnedSavedView with a pinned favorite", () => {
	beforeEach(() => {
		localStorage.clear();
		trackEvent.mockClear();
	});

	it("scopes entries to the favorite and the notes its relationships link to", () => {
		const { result } = renderHook(() =>
			usePinnedSavedView("/vault", [projectView], entries),
		);

		act(() => result.current.pinFavorite(community.path));

		expect(result.current.pinnedFavorite).toEqual(community);
		expect(result.current.pinnedView).toBeNull();
		expect(result.current.isPinned).toBe(true);
		expect(result.current.scopedEntries).toEqual([alice, roadmap, community]);
		expect(result.current.creationType).toBeNull();
		expect(result.current.creationProperties).toEqual({});
		expect(trackEvent).toHaveBeenCalledWith("favorite_pinned");
	});

	it("keeps the pinned favorite after a restart", () => {
		const first = renderHook(() =>
			usePinnedSavedView("/vault", [projectView], entries),
		);
		act(() => first.result.current.pinFavorite(community.path));
		first.unmount();

		expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")).toEqual({
			favoritePath: community.path,
		});
		const restored = renderHook(() =>
			usePinnedSavedView("/vault", [projectView], entries),
		);
		expect(restored.result.current.pinnedFavorite).toEqual(community);
		expect(restored.result.current.scopedEntries).toEqual([
			alice,
			roadmap,
			community,
		]);
	});

	it("lets a pinned view and a pinned favorite replace each other", () => {
		const { result } = renderHook(() =>
			usePinnedSavedView("/vault", [projectView], entries),
		);

		act(() => result.current.pinFavorite(community.path));
		act(() => result.current.pinView(projectView.filename));
		expect(result.current.pinnedView).toEqual(projectView);
		expect(result.current.pinnedFavorite).toBeNull();
		expect(result.current.scopedEntries).toEqual([outside]);

		act(() => result.current.pinFavorite(community.path));
		expect(result.current.pinnedView).toBeNull();
		expect(result.current.pinnedFavorite).toEqual(community);
	});

	it("unpins the favorite and shows the whole vault again", () => {
		const { result } = renderHook(() =>
			usePinnedSavedView("/vault", [projectView], entries),
		);
		act(() => result.current.pinFavorite(community.path));

		act(() => result.current.unpinView());

		expect(result.current.pinnedFavorite).toBeNull();
		expect(result.current.isPinned).toBe(false);
		expect(result.current.scopedEntries).toEqual(entries);
		expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
		expect(trackEvent).toHaveBeenCalledWith("favorite_unpinned");
	});

	it("drops the scope when the pinned note is no longer a favorite", () => {
		localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({ favoritePath: community.path }),
		);
		const unfavorited = { ...community, favorite: false };
		const { result } = renderHook(() =>
			usePinnedSavedView(
				"/vault",
				[projectView],
				[alice, roadmap, outside, unfavorited],
			),
		);

		expect(result.current.pinnedFavorite).toBeNull();
		expect(result.current.isPinned).toBe(false);
		expect(result.current.scopedEntries).toHaveLength(4);
	});
});
