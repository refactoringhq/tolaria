import { describe, expect, it } from "vitest";
import { buildLocalVaultWorkspaceSnapshot } from "./localVaultSnapshot";
import { vaultFile } from "./localVaultSnapshotTestFixtures";
import {
	mobileKanbanPresentationForSelection,
	rememberMobileCollectionLayouts,
} from "./mobileKanbanLayouts";
import {
	mobileKanbanColumnIndex,
	mobileKanbanColumns,
	mobileKanbanColumnWidth,
	mobileKanbanPresentation,
} from "./mobileKanbanModel";
import { note } from "./mobileSavedViewsTestFixtures";

describe("mobile Kanban model", () => {
	it("matches desktop configured order and hidden columns", () => {
		const presentation = mobileKanbanPresentation({
			type: "kanban",
			groupBy: "status",
			columnOrder: ["", "Active", "Done"],
			hiddenColumns: ["Done"],
		});
		if (!presentation) throw new Error("Expected Kanban presentation");
		const columns = mobileKanbanColumns(
			[
				note({ id: "active", status: "Active" }),
				note({ id: "done", status: "Done" }),
				note({ id: "missing", status: "" }),
			],
			presentation,
		);

		expect(columns.map(({ value }) => value)).toEqual(["", "Active"]);
		expect(columns[0].notes.map(({ id }) => id)).toEqual(["missing"]);
	});

	it("keeps configured empty stages in the mobile Kanban projection", () => {
		const presentation = mobileKanbanPresentation({
			type: "kanban",
			groupBy: "status",
			columnOrder: ["Active", "Review", "Done"],
			showEmptyColumns: true,
		});
		if (!presentation) throw new Error("Expected Kanban presentation");
		const columns = mobileKanbanColumns(
			[note({ id: "active", status: "Active" })],
			presentation,
		);

		expect(
			columns.map(({ value, notes: columnNotes }) => [
				value,
				columnNotes.length,
			]),
		).toEqual([
			["Active", 1],
			["Review", 0],
			["Done", 0],
			["", 0],
		]);
	});

	it("groups array-valued properties using the desktop joined-value semantics", () => {
		const presentation = mobileKanbanPresentation({
			type: "kanban",
			groupBy: "labels",
		});
		if (!presentation) throw new Error("Expected Kanban presentation");
		const columns = mobileKanbanColumns(
			[
				note({
					id: "tagged",
					properties: [
						{ key: "labels", label: "Labels", value: ["One", "Two"] },
					],
				}),
				note({ id: "empty", properties: [] }),
			],
			presentation,
		);

		expect(columns.map(({ value }) => value)).toEqual(["One, Two", ""]);
		expect(columns[0].notes.map(({ id }) => id)).toEqual(["tagged"]);
	});

	it("uses the exact custom property key from desktop grouping instead of mobile display fields", () => {
		const presentation = mobileKanbanPresentation({
			type: "kanban",
			groupBy: "favorite",
		});
		if (!presentation) throw new Error("Expected Kanban presentation");
		const columns = mobileKanbanColumns(
			[
				note({
					favorite: true,
					properties: [{ key: "favorite", label: "Favorite", value: "Later" }],
				}),
				note({
					favorite: false,
					properties: [{ key: "Favorite", label: "Favorite", value: "Soon" }],
				}),
			],
			presentation,
		);

		expect(columns.map(({ value }) => value)).toEqual(["Later", ""]);
		expect(columns[0].notes).toHaveLength(1);
		expect(columns.at(-1)?.notes).toHaveLength(1);
	});

	it("sizes phone pages and two-column tablet tracks without snap gaps or overflow", () => {
		expect(mobileKanbanColumnWidth(390, 8, false)).toBe(390);
		expect(mobileKanbanColumnWidth(834, 8, true)).toBe(405);
	});

	it("keeps the phone column indicator in sync with scroll position", () => {
		expect(mobileKanbanColumnIndex(0, 390, 4)).toBe(0);
		expect(mobileKanbanColumnIndex(390, 390, 4)).toBe(1);
		expect(mobileKanbanColumnIndex(1170, 390, 4)).toBe(3);
		expect(mobileKanbanColumnIndex(1560, 390, 4)).toBe(3);
		expect(mobileKanbanColumnIndex(-390, 390, 4)).toBe(0);
		expect(mobileKanbanColumnIndex(0, 0, 4)).toBe(0);
	});

	it("rejects unsupported or malformed presentations without changing list behavior", () => {
		expect(mobileKanbanPresentation({ type: "calendar" })).toBeNull();
		expect(mobileKanbanPresentation(null)).toBeNull();
	});

	it("resolves the existing read-only layout document by its desktop collection key", () => {
		const vaultPath = "file:///fixture";
		rememberMobileCollectionLayouts(vaultPath, [
			{
				relativePath: "layouts/YnVpbHRpbjphbGw.yml",
				content:
					"collection: builtin:all\npresentation: { type: kanban, groupBy: status, properties: [priority] }\n",
			},
		]);
		const snapshot = {
			source: { vaultPath },
			views: [],
		} as never;

		expect(
			mobileKanbanPresentationForSelection(snapshot, {
				kind: "item",
				id: "all-notes",
				label: "All Notes",
				sectionId: "primary",
			}),
		).toEqual({
			type: "kanban",
			groupBy: "status",
			properties: ["priority"],
			columnOrder: [],
			collapsedColumns: [],
			hiddenColumns: [],
			showEmptyColumns: false,
		});
	});

	it("loads collection layout files as snapshot metadata without rewriting the source file", () => {
		const layout = vaultFile(
			"layouts/YnVpbHRpbjphbGw.yml",
			"collection: builtin:all\npresentation: { type: kanban, groupBy: status }\n",
		);
		const snapshot = buildLocalVaultWorkspaceSnapshot({
			files: [layout],
			vaultLabel: "Fixture",
			vaultPath: "/fixture",
		});

		expect(
			mobileKanbanPresentationForSelection(snapshot, {
				kind: "item",
				id: "all-notes",
				label: "All Notes",
				sectionId: "primary",
			}),
		).toMatchObject({ type: "kanban", groupBy: "status" });
		expect(layout.content).toBe(
			"collection: builtin:all\npresentation: { type: kanban, groupBy: status }\n",
		);
	});

	it("matches the desktop UTF-8 collection-layout filename for a custom type", () => {
		const vaultPath = "file:///unicode";
		rememberMobileCollectionLayouts(vaultPath, [
			{
				relativePath: "layouts/dHlwZTpDYWbDqQ.yml",
				content:
					"collection: 'type:Café'\npresentation: { type: kanban, groupBy: status }\n",
			},
		]);
		const snapshot = { source: { vaultPath }, views: [] } as never;

		expect(
			mobileKanbanPresentationForSelection(snapshot, {
				kind: "item",
				id: "cafe",
				sectionId: "types",
				typeName: "Café",
			}),
		).toMatchObject({ type: "kanban", groupBy: "status" });
	});

	it("ignores layout-looking files unless their path encodes the recorded collection", () => {
		const snapshot = {
			source: { vaultPath: "file:///mismatch" },
			views: [],
		} as never;
		rememberMobileCollectionLayouts("file:///mismatch", [
			{
				relativePath: "layouts/arbitrary.yml",
				content: "collection: builtin:all\npresentation: { type: kanban }\n",
			},
			{
				relativePath: "layouts/YnVpbHRpbjphbGw.yaml",
				content: "collection: builtin:all\npresentation: { type: kanban }\n",
			},
		]);
		expect(
			mobileKanbanPresentationForSelection(snapshot, {
				kind: "item",
				id: "all-notes",
				label: "All Notes",
				sectionId: "primary",
			}),
		).toBeNull();
	});

	it("prefers the presentation stored in the selected saved-view YAML", () => {
		const view = {
			id: "view-projects",
			filename: "projects.yml",
			definition: { presentation: { type: "kanban", groupBy: "status" } },
		};
		const snapshot = { views: [view] } as never;
		expect(
			mobileKanbanPresentationForSelection(snapshot, {
				kind: "item",
				id: view.id,
				viewId: view.id,
				label: "Projects",
				sectionId: "views",
			}),
		).toMatchObject({ type: "kanban", groupBy: "status" });
	});
});
