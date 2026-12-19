import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { presentationFromViewDefinition } from "../../collections/presentationConfig";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import type { ViewFile } from "../../types";
import { makeSavedCollectionView } from "./collectionLayoutTestUtils";
import { stagesByGroupFrom } from "./kanbanGroupStages";
import { allStageColumns, groupEntries, orderColumns } from "./kanbanModel";
import {
	type CollectionLayoutSource,
	useCollectionLayout,
} from "./useCollectionLayout";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../lib/telemetry", () => ({ trackEvent: vi.fn() }));

const notes = [
	makeEntry({
		path: "/vault/blue.md",
		title: "Blue card",
		status: "Doing",
		properties: { Category: "Blue" },
	}),
	makeEntry({
		path: "/vault/green.md",
		title: "Green card",
		status: "Done",
		properties: { Category: "Green" },
	}),
];

function statusBoard(presentation: Record<string, unknown> = {}) {
	let current = makeSavedCollectionView({
		type: "kanban",
		groupBy: "status",
		columnOrder: ["Doing", "Paused", "Done"],
		collapsedColumns: ["Done"],
		hiddenColumns: [],
		showEmptyColumns: true,
		...presentation,
	});
	const update = vi.fn(
		(_filename: string, patch: Partial<ViewFile["definition"]>) => {
			current = {
				...current,
				definition: { ...current.definition, ...patch },
			};
		},
	);
	const source = (): CollectionLayoutSource => ({
		selection: { kind: "view", filename: current.filename },
		presentation: presentationFromViewDefinition(current.definition),
		views: [current],
		onUpdateViewDefinition: update,
		visibleEntries: notes,
	});
	return {
		get saved() {
			return current.definition.presentation;
		},
		source,
	};
}

type Layout = ReturnType<typeof useCollectionLayout>;

function boardColumns(layout: Layout): string[] {
	const present = groupEntries(notes, layout.groupBy).keys();
	return layout.showEmptyColumns
		? allStageColumns(present, layout.columnOrder)
		: orderColumns(present, layout.columnOrder);
}

function renderBoard(board: ReturnType<typeof statusBoard>) {
	return renderHook(() => useCollectionLayout(board.source()));
}

describe("Kanban stages per grouping property", () => {
	it("drops the previous property's empty stages when the grouping changes", () => {
		const board = statusBoard();
		const { result } = renderBoard(board);
		expect(boardColumns(result.current)).toEqual([
			"Doing",
			"Paused",
			"Done",
			"",
		]);

		act(() => result.current.changeGroupBy("Category"));

		expect(boardColumns(result.current)).toEqual(["Blue", "Green", ""]);
		expect(result.current.collapsedColumns).toEqual([]);
		expect(board.saved).toEqual(
			expect.objectContaining({ groupBy: "Category", columnOrder: [] }),
		);
	});

	it("restores the remembered stages and order when switching back", () => {
		const board = statusBoard();
		const { result } = renderBoard(board);
		act(() => result.current.changeGroupBy("Category"));
		act(() => result.current.changeColumnOrder(["Green", "Blue"]));

		act(() => result.current.changeGroupBy("status"));
		expect(boardColumns(result.current)).toEqual([
			"Doing",
			"Paused",
			"Done",
			"",
		]);
		expect(result.current.collapsedColumns).toEqual(["Done"]);

		act(() => result.current.changeGroupBy("Category"));
		expect(boardColumns(result.current)).toEqual(["Green", "Blue", ""]);
	});

	it("keeps the remembered stages after the board is reopened", () => {
		const board = statusBoard();
		const first = renderBoard(board);
		act(() => first.result.current.changeGroupBy("Category"));
		first.unmount();

		const { result } = renderBoard(board);
		expect(result.current.groupBy).toBe("Category");
		expect(result.current.columnOrder).toEqual([]);
		act(() => result.current.changeGroupBy("status"));
		expect(result.current.columnOrder).toEqual(["Doing", "Paused", "Done"]);
	});

	it("keeps no stale stages when empty stages are off", () => {
		const board = statusBoard({
			showEmptyColumns: false,
			hiddenColumns: ["Done"],
		});
		const { result } = renderBoard(board);

		act(() => result.current.changeGroupBy("Category"));

		expect(boardColumns(result.current)).toEqual(["Blue", "Green", ""]);
		expect(result.current.hiddenColumns).toEqual([]);
	});

	it("leaves no put-away stages in the View file once every property is back in place", () => {
		const board = statusBoard();
		const { result } = renderBoard(board);
		act(() => result.current.changeGroupBy("Category"));
		expect(board.saved?.stagesByGroup).toEqual({
			status: {
				columnOrder: ["Doing", "Paused", "Done"],
				collapsedColumns: ["Done"],
				hiddenColumns: [],
			},
		});

		act(() => result.current.changeGroupBy("status"));
		expect(board.saved).not.toHaveProperty("stagesByGroup");
	});
});

describe("stagesByGroupFrom", () => {
	it("ignores malformed and empty remembered stages", () => {
		expect(stagesByGroupFrom(["status"])).toEqual({});
		expect(
			stagesByGroupFrom({
				status: { columnOrder: ["Doing", 3], hiddenColumns: "Done" },
				Category: { columnOrder: [] },
				Owner: null,
			}),
		).toEqual({
			status: {
				columnOrder: ["Doing"],
				collapsedColumns: [],
				hiddenColumns: [],
			},
		});
	});
});
