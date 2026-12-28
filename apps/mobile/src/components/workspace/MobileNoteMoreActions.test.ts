// @vitest-environment jsdom
import { act, type ComponentProps, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { workspaceScenarioForId } from "../../fixtures/workspaceFixtures";
import type { MobileNote } from "../../workspace/mobileWorkspaceModel";
import { NoteMoreActionRows } from "./MobileNoteMoreActions";
import type { MobileRawEditorAction } from "./MobileWorkspaceActionSheet.types";

vi.mock("react-native", () => ({
	View: ({ children }: { children?: ReactNode }) =>
		createElement("div", null, children),
	StyleSheet: { create: (value: object) => value },
}));
vi.mock("phosphor-react-native", () =>
	Object.fromEntries(
		[
			"ArchiveIcon",
			"ArrowClockwise",
			"ArrowCounterClockwise",
			"ArrowsInLineHorizontal",
			"ArrowsOutLineHorizontal",
			"CheckCircle",
			"ClipboardText",
			"Code",
			"FolderOpen",
			"MagnifyingGlass",
			"MapTrifold",
			"PencilSimple",
			"ShareNetwork",
			"Smiley",
			"Star",
			"TextAa",
			"Trash",
		].map((name) => [name, () => null]),
	),
);
vi.mock("../ui/button", () => ({
	Button: ({
		accessibilityLabel,
		accessibilityState,
		onPress,
		testID,
	}: {
		accessibilityLabel: string;
		accessibilityState?: { selected?: boolean };
		onPress: () => void;
		testID?: string;
	}) =>
		createElement("button", {
			"aria-label": accessibilityLabel,
			"aria-selected": accessibilityState?.selected,
			"data-testid": testID,
			onClick: onPress,
			type: "button",
		}),
}));
vi.mock("../ui/text", () => ({ Text: () => null }));
vi.mock("../../ui/theme/useMobileTheme", async () => {
	const { mobileMetrics } = await import("../../ui/mobileMetrics");
	const { mobilePalettes } = await import("../../ui/theme/mobilePalette");
	return {
		useMobileStyles: (factory: (colors: object, metrics: object) => object) =>
			factory(mobilePalettes.light, mobileMetrics[1.2]),
	};
});

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	host = document.createElement("div");
	root = createRoot(host);
});
afterEach(async () => {
	await act(async () => root.unmount());
	vi.unstubAllGlobals();
});

const markdownNote = workspaceScenarioForId("default").notes[0];

function noteActionProps(
	note: MobileNote,
	rawEditor?: MobileRawEditorAction,
	group: ComponentProps<typeof NoteMoreActionRows>["group"] = "note",
) {
	const noop = vi.fn();
	return {
		group,
		canRedoWorkspaceEdit: false,
		canUndoWorkspaceEdit: false,
		note,
		onClose: vi.fn(),
		onCopyFilePath: noop,
		onDeleteNote: noop,
		onEnterNeighborhood: noop,
		onOpenFileInDefaultApp: noop,
		onOpenFindInNote: noop,
		onOpenMoveNoteToFolder: noop,
		onOpenReplaceInNote: noop,
		onOpenRenameNoteFile: noop,
		onRenameNoteFileToTitle: noop,
		onRedoWorkspaceEdit: noop,
		onRemoveNoteIcon: noop,
		onSetArchived: noop,
		onSetOrganized: noop,
		onToggleFavorite: vi.fn(),
		onToggleNoteWidth: noop,
		onUndoWorkspaceEdit: noop,
		rawEditor,
	};
}

async function renderRows(props: ReturnType<typeof noteActionProps>) {
	await act(async () => root.render(createElement(NoteMoreActionRows, props)));
}

function row(testID: string) {
	return host.querySelector<HTMLButtonElement>(`[data-testid="${testID}"]`);
}

function rowIds() {
	return [...host.querySelectorAll("[data-testid]")].map((element) =>
		element.getAttribute("data-testid"),
	);
}

it("offers Star or Unstar for the note and closes the menu after toggling", async () => {
	const props = noteActionProps({ ...markdownNote, favorite: false });
	await renderRows(props);
	expect(
		row("workspace-action-toggle-favorite")?.getAttribute("aria-label"),
	).toBe("Add to Favorites");
	await act(async () => row("workspace-action-toggle-favorite")?.click());
	expect(props.onToggleFavorite).toHaveBeenCalledOnce();
	expect(props.onClose).toHaveBeenCalledOnce();

	await renderRows(noteActionProps({ ...markdownNote, favorite: true }));
	expect(
		row("workspace-action-toggle-favorite")?.getAttribute("aria-label"),
	).toBe("Remove from Favorites");
});

it("shows the phone raw editor item with its current state and toggles it", async () => {
	const onToggle = vi.fn();
	const props = noteActionProps(markdownNote, { active: false, onToggle });
	await renderRows(props);
	const raw = row("workspace-action-toggle-raw-editor");
	expect(raw?.getAttribute("aria-label")).toBe("Open the raw editor");
	expect(raw?.getAttribute("aria-selected")).toBe("false");
	await act(async () => raw?.click());
	expect(onToggle).toHaveBeenCalledOnce();
	expect(props.onClose).toHaveBeenCalledOnce();

	await renderRows(noteActionProps(markdownNote, { active: true, onToggle }));
	expect(
		row("workspace-action-toggle-raw-editor")?.getAttribute("aria-label"),
	).toBe("Return to the editor");
	expect(
		row("workspace-action-toggle-raw-editor")?.getAttribute("aria-selected"),
	).toBe("true");
});

it("offers undo and redo when history is available and closes after applying", async () => {
	const props = {
		...noteActionProps(markdownNote, undefined, "edit"),
		canUndoWorkspaceEdit: true,
		onRedoWorkspaceEdit: vi.fn(),
		onUndoWorkspaceEdit: vi.fn(),
	};
	await renderRows(props);
	expect(row("workspace-action-undo-edit")?.getAttribute("aria-label")).toBe(
		"Undo",
	);
	expect(row("workspace-action-redo-edit")).toBeNull();
	await act(async () => row("workspace-action-undo-edit")?.click());
	expect(props.onUndoWorkspaceEdit).toHaveBeenCalledOnce();
	expect(props.onClose).toHaveBeenCalledOnce();

	await renderRows({
		...props,
		canRedoWorkspaceEdit: true,
		canUndoWorkspaceEdit: false,
	});
	expect(row("workspace-action-undo-edit")).toBeNull();
	expect(row("workspace-action-redo-edit")?.getAttribute("aria-label")).toBe(
		"Redo",
	);
	await act(async () => row("workspace-action-redo-edit")?.click());
	expect(props.onRedoWorkspaceEdit).toHaveBeenCalledOnce();
	expect(props.onClose).toHaveBeenCalledTimes(2);
});

it("keeps every existing note action next to the phone raw editor item", async () => {
	await renderRows(noteActionProps({ ...markdownNote, icon: "🧭" }));
	const tabletRows = rowIds();
	await renderRows(
		noteActionProps(
			{ ...markdownNote, icon: "🧭" },
			{ active: false, onToggle: vi.fn() },
		),
	);
	expect(rowIds()).toEqual([
		"workspace-action-toggle-favorite",
		"workspace-action-organize-note",
		"workspace-action-archive-note",
		"workspace-action-toggle-raw-editor",
		"workspace-action-open-neighborhood",
		"workspace-action-remove-note-icon",
		"workspace-action-toggle-note-width",
		"workspace-action-delete-note",
	]);
	expect(
		rowIds().filter((id) => id !== "workspace-action-toggle-raw-editor"),
	).toEqual(tabletRows);
});
