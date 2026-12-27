import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	APP_COMMAND_EVENT_NAME,
	APP_COMMAND_IDS,
} from "../../hooks/appCommandDispatcher";
import { TABLET_LAYOUT_QUERY } from "../../hooks/useTabletSidebar";
import { trackEvent } from "../../lib/telemetry";
import { stubMediaQueries } from "../../test-utils/mediaQueries";
import * as platform from "../../utils/platform";
import { TooltipProvider } from "../ui/tooltip";
import { NoteListHeader } from "./NoteListHeader";

vi.mock("../../lib/telemetry", () => ({
	trackEvent: vi.fn(),
}));

const baseProps = {
	title: "Inbox",
	typeDocument: null,
	isEntityView: false,
	listSort: "modified" as const,
	listDirection: "desc" as const,
	customProperties: [],
	searchVisible: false,
	search: "",
	isSearching: false,
	searchInputRef: { current: null },
	onSortChange: vi.fn(),
	onCreateNote: vi.fn(),
	onOpenType: vi.fn(),
	onToggleSearch: vi.fn(),
	onSearchChange: vi.fn(),
	onSearchKeyDown: vi.fn(),
};

function renderHeader(
	overrides: Partial<Parameters<typeof NoteListHeader>[0]> = {},
) {
	return render(<NoteListHeader {...baseProps} {...overrides} />, {
		wrapper: TooltipProvider,
	});
}

describe("NoteListHeader title space", () => {
	beforeEach(() => vi.clearAllMocks());

	it("keeps the title visible and restores the expand-sidebar action when collapsed", () => {
		renderHeader({ sidebarCollapsed: true });

		expect(screen.getByRole("heading", { name: "Inbox" })).toBeVisible();
		expect(
			screen.getByRole("button", { name: "Expand sidebar" }),
		).toBeVisible();
	});

	it.each([
		{ collapsed: false, label: "Collapse sidebar", command: APP_COMMAND_IDS.viewEditorList },
		{ collapsed: true, label: "Expand sidebar", command: APP_COMMAND_IDS.viewAll },
	])("places the $label control before the title with custom window chrome", ({ collapsed, label, command }) => {
		const chrome = vi.spyOn(platform, "shouldUseCustomWindowChrome").mockReturnValue(true);
		const onCommand = vi.fn();
		window.addEventListener(APP_COMMAND_EVENT_NAME, onCommand);
		try {
			renderHeader({ sidebarCollapsed: collapsed });
			const heading = screen.getByRole("heading", { name: "Inbox" });
			const button = screen.getByRole("button", { name: label });
			expect(button.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
			fireEvent.click(button);
			expect(onCommand).toHaveBeenCalledWith(expect.objectContaining({ detail: command }));
		} finally {
			window.removeEventListener(APP_COMMAND_EVENT_NAME, onCommand);
			chrome.mockRestore();
		}
	});

	it("shows the properties action tooltip on keyboard focus", async () => {
		renderHeader({
			propertyPicker: {
				scope: "all",
				availableProperties: ["status"],
				currentDisplay: ["status"],
				onSave: vi.fn(),
				triggerTitle: "Show properties",
			},
		});

		const propertiesButton = screen.getByRole("button", {
			name: "Show properties",
		});
		fireEvent.focus(propertiesButton);

		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			"Show properties",
		);
		fireEvent.click(propertiesButton);
		expect(propertiesButton).toHaveAttribute("aria-expanded", "true");
		const picker = screen.getByRole("dialog");
		expect(picker).toBeVisible();
		expect(propertiesButton).toHaveAttribute("aria-controls", picker.id);
	});

	it("uses the layout's field-picker label when card visibility has no toggle", () => {
		renderHeader({
			propertyPicker: {
				scope: "view",
				availableProperties: ["owner"],
				currentDisplay: ["owner"],
				onSave: vi.fn(),
				triggerTitle: "Card fields",
				usePickerTitle: true,
			},
		});

		expect(screen.getByRole("button", { name: "Card fields" })).toBeVisible();
	});

	it("shows the sort action tooltip on keyboard focus", async () => {
		renderHeader();

		const sortButton = screen.getByRole("button", { name: "Sort notes" });
		fireEvent.focus(sortButton);

		expect(await screen.findByRole("tooltip")).toHaveTextContent("Sort notes");
	});

	it("keeps the stable create-note name for its tooltip and accessible name", async () => {
		renderHeader();

		const createButton = screen.getByRole("button", {
			name: "Create new note",
		});
		fireEvent.focus(createButton);

		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			"Create new note",
		);
	});

	it("expands the sidebar from the note-list header", () => {
		const commandListener = vi.fn();
		window.addEventListener(APP_COMMAND_EVENT_NAME, commandListener);

		try {
			renderHeader({ sidebarCollapsed: true });
			fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));

			expect(commandListener).toHaveBeenCalledTimes(1);
			const commandEvent = commandListener.mock.calls[0]?.[0];
			expect(commandEvent).toBeInstanceOf(CustomEvent);
			if (!(commandEvent instanceof CustomEvent))
				throw new Error("Expected sidebar expansion command event");
			expect(commandEvent.detail).toBe(APP_COMMAND_IDS.viewAll);
			expect(trackEvent).toHaveBeenCalledWith(
				"sidebar_expanded_from_note_list_header",
			);
		} finally {
			window.removeEventListener(APP_COMMAND_EVENT_NAME, commandListener);
		}
	});

	it("uses the latest create callback after focus-driven state updates settle", async () => {
		vi.useFakeTimers();
		const staleCreate = vi.fn();
		const latestCreate = vi.fn();
		const { rerender } = renderHeader({ onCreateNote: staleCreate });
		const rawEditor = document.createElement("div");
		rawEditor.className = "raw-editor-codemirror";
		const rawInput = document.createElement("textarea");
		rawEditor.append(rawInput);
		document.body.append(rawEditor);
		rawInput.focus();

		const createButton = screen.getByRole("button", {
			name: "Create new note",
		});
		fireEvent.mouseDown(createButton);
		fireEvent.click(createButton);
		rerender(<NoteListHeader {...baseProps} onCreateNote={latestCreate} />);
		await act(async () => vi.runAllTimersAsync());

		expect(staleCreate).not.toHaveBeenCalled();
		expect(latestCreate).toHaveBeenCalledOnce();
		rawEditor.remove();
		vi.useRealTimers();
	});
});

describe("the sidebar's button over the note list in a browser", () => {
	beforeEach(() => vi.stubEnv("VITE_TOLARIA_WEB_BUILD", "true"));

	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("puts the sidebar away on a tablet, which has no divider to click", () => {
		stubMediaQueries({ [TABLET_LAYOUT_QUERY]: true });
		const onCommand = vi.fn();
		window.addEventListener(APP_COMMAND_EVENT_NAME, onCommand);
		renderHeader({ sidebarCollapsed: false });
		fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
		window.removeEventListener(APP_COMMAND_EVENT_NAME, onCommand);
		expect(onCommand).toHaveBeenCalledWith(
			expect.objectContaining({ detail: APP_COMMAND_IDS.viewEditorList }),
		);
	});

	it("only brings it back elsewhere", () => {
		stubMediaQueries({ [TABLET_LAYOUT_QUERY]: false });
		renderHeader({ sidebarCollapsed: false });
		expect(
			screen.queryByRole("button", { name: "Collapse sidebar" }),
		).toBeNull();
	});

	it("is missing over a list no sidebar belongs to, which is searched from here", () => {
		stubMediaQueries({ [TABLET_LAYOUT_QUERY]: true });
		renderHeader({ sidebarCollapsed: true, withoutSidebar: true });
		expect(screen.queryByRole("button", { name: "Expand sidebar" })).toBeNull();
		expect(
			screen.getByRole("button", { name: "Search notes" }),
		).not.toHaveClass("note-list-search-action");
	});
});
