import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { KanbanLayout } from "./KanbanLayout";

const entries = [
	makeEntry({
		path: "/vault/a.md",
		title: "Alpha",
		status: "Doing",
		properties: { owner: "Ada" },
	}),
	makeEntry({ path: "/vault/b.md", title: "Beta", status: null }),
];

function createBoardProps(
	overrides: Partial<Parameters<typeof KanbanLayout>[0]> = {},
) {
	return {
		entries,
		allEntries: entries,
		groupBy: "status",
		showEmptyColumns: false,
		onShowEmptyColumnsChange: vi.fn(),
		properties: ["owner"],
		columnOrder: [],
		onColumnOrderChange: vi.fn(),
		collapsedColumns: [] as string[],
		hiddenColumns: [] as string[],
		onToggleColumnCollapsed: vi.fn(),
		onToggleColumnHidden: vi.fn(),
		onOpen: vi.fn(),
		onMove: vi.fn(),
		locale: "en" as const,
		typeEntryMap: {},
		selectedNotePath: "/vault/a.md",
		...overrides,
	};
}

function renderBoard(
	overrides: Partial<Parameters<typeof KanbanLayout>[0]> = {},
) {
	const props = createBoardProps(overrides);
	render(<KanbanLayout {...props} />);
	return props;
}

describe("KanbanLayout", () => {
	it("shows every value as a column, including notes without a value", () => {
		renderBoard();
		const columns = screen.getAllByTestId("kanban-column");
		expect(columns.map((column) => column.dataset.kanbanColumn)).toEqual([
			"Doing",
			"",
		]);
		expect(within(columns[1]).getByText("No value")).toBeInTheDocument();
		expect(within(columns[1]).getByText("Beta")).toBeInTheDocument();
	});

	it("shows remembered empty stages when enabled", () => {
		const props = renderBoard({
			entries: [entries[0]],
			allEntries: [entries[0]],
			columnOrder: ["Doing", "Review", "Done"],
			showEmptyColumns: true,
		});
		const columns = screen.getAllByTestId("kanban-column");
		expect(columns.map((column) => column.dataset.kanbanColumn)).toEqual([
			"Doing",
			"Review",
			"Done",
			"",
		]);
		expect(columns[1]).toHaveAttribute("data-kanban-column", "Review");
		expect(props.onMove).not.toHaveBeenCalled();
		expect(
			screen.getByRole("switch", { name: "Show empty stages" }),
		).toHaveAttribute("aria-checked", "true");
	});

	it("hides the empty No value stage when empty stages are off", () => {
		renderBoard({
			entries: [entries[0]],
			allEntries: [entries[0]],
			columnOrder: ["", "Doing", "Review"],
		});
		expect(
			screen
				.getAllByTestId("kanban-column")
				.map((column) => column.dataset.kanbanColumn),
		).toEqual(["Doing"]);
		expect(screen.queryByText("No value")).not.toBeInTheDocument();
	});

	it("leaves a hidden empty No value stage out of the hidden stages when empty stages are off", () => {
		renderBoard({
			entries: [entries[0]],
			allEntries: [entries[0]],
			hiddenColumns: [""],
		});
		expect(screen.queryByText("No value")).not.toBeInTheDocument();
	});

	it("passes the full stage order, with the empty No value stage, when enabling empty stages", () => {
		const props = renderBoard({
			entries: [entries[0]],
			allEntries: [entries[0]],
			columnOrder: ["", "Doing"],
		});
		fireEvent.click(screen.getByRole("switch", { name: "Show empty stages" }));
		expect(props.onShowEmptyColumnsChange).toHaveBeenCalledWith(true, [
			"",
			"Doing",
		]);
	});

	it("discovers empty stages from cards outside the current collection", () => {
		const outsideCollection = makeEntry({
			path: "/vault/review.md",
			title: "Review card",
			status: "Review",
		});
		renderBoard({
			entries: [entries[0]],
			allEntries: [entries[0], outsideCollection],
			showEmptyColumns: true,
		});

		expect(
			screen
				.getAllByTestId("kanban-column")
				.map((column) => column.dataset.kanbanColumn),
		).toEqual(["Doing", "Review", ""]);
		expect(
			screen.queryByRole("button", { name: "Review card" }),
		).not.toBeInTheDocument();
	});

	it.each([false, true])(
		"keeps the empty stages switch outside the scrolling board when showEmptyColumns is %s",
		(showEmptyColumns) => {
			renderBoard({ columnOrder: ["Doing", "Review"], showEmptyColumns });
			const board = screen.getByTestId("kanban-board");
			const toggle = screen.getByRole("switch", { name: "Show empty stages" });
			expect(board).not.toContainElement(toggle);
			expect(within(board).getAllByTestId("kanban-column")).toHaveLength(
				showEmptyColumns ? 3 : 2,
			);
		},
	);

	it("saves the visible stages when enabling empty columns", () => {
		const props = renderBoard();
		fireEvent.click(screen.getByRole("switch", { name: "Show empty stages" }));
		expect(props.onShowEmptyColumnsChange).toHaveBeenCalledWith(true, [
			"Doing",
			"",
		]);
	});

	it("renders card fields with the note-list property chips", () => {
		renderBoard();
		const alphaCard = screen.getByRole("button", { name: "Alpha" });
		expect(within(alphaCard).getByTestId("property-chips")).toHaveTextContent(
			"Ada",
		);
		expect(alphaCard).toHaveAttribute("data-selected", "true");
	});

	it("renders shared status chips with a visible dot", () => {
		const entry = makeEntry({
			path: "/vault/status.md",
			title: "Status note",
			status: "Doing",
		});
		renderBoard({
			entries: [entry],
			allEntries: [entry],
			properties: ["status"],
		});

		const card = screen.getByRole("button", { name: "Status note" });
		const chip = within(card).getByTestId("property-chip-status-0");
		expect(chip).toHaveTextContent("Doing");
		expect(chip.querySelector('[data-testid="status-chip-dot"]')).toHaveClass(
			"size-[7px]",
		);
	});

	it("shows the note icon before the title and keeps iconless titles unchanged", () => {
		const withIcon = makeEntry({
			path: "/vault/icon.md",
			title: "Icon note",
			status: "Doing",
			icon: "✨",
		});
		const withoutIcon = makeEntry({
			path: "/vault/plain.md",
			title: "Plain note",
			status: "Doing",
		});
		renderBoard({
			entries: [withIcon, withoutIcon],
			allEntries: [withIcon, withoutIcon],
		});

		const iconCard = screen.getByRole("button", { name: "Icon note" });
		const icon = within(iconCard).getByTestId("kanban-card-title-icon");
		expect(icon).toHaveTextContent("✨");
		expect(
			iconCard.querySelector('[data-testid="kanban-card-title"]')
				?.firstElementChild,
		).toContainElement(icon);
		const titleRow = within(iconCard).getByTestId("kanban-card-title");
		expect(titleRow).toHaveClass("items-start", "gap-2");
		expect(titleRow.lastElementChild).toHaveClass("line-clamp-2");
		expect(
			within(screen.getByRole("button", { name: "Plain note" })).queryByTestId(
				"kanban-card-title-icon",
			),
		).not.toBeInTheDocument();
	});

	it("resolves linked card fields against the whole vault, like list rows", () => {
		const person = makeEntry({
			path: "/vault/person-ada.md",
			filename: "person-ada.md",
			title: "Ada Lovelace",
			isA: "Person",
		});
		const linked = makeEntry({
			path: "/vault/c.md",
			title: "Gamma",
			status: "Doing",
			relationships: { owner: ["[[person-ada]]"] },
		});
		renderBoard({ entries: [linked], allEntries: [linked, person] });
		const chips = within(
			screen.getByRole("button", { name: "Gamma" }),
		).getByTestId("property-chips");
		expect(chips).toHaveTextContent("Ada Lovelace");
		expect(chips).not.toHaveTextContent("person-ada");
	});

	it("opens a card on click from a native, keyboard-focusable button", () => {
		const props = renderBoard();
		const alphaCard = screen.getByRole("button", { name: "Alpha" });
		expect(alphaCard.tagName).toBe("BUTTON");
		fireEvent.click(alphaCard);
		expect(props.onOpen).toHaveBeenCalledWith(entries[0], expect.anything());
		expect(screen.getByRole("button", { name: "No value" }).tagName).toBe(
			"BUTTON",
		);
	});

	it("only opens cards where the notes can't be changed", () => {
		const props = renderBoard({ onMove: undefined });
		const card = screen.getByRole("button", { name: /Alpha/ });

		expect(card).not.toHaveAttribute("aria-roledescription");
		fireEvent.click(card);
		expect(props.onOpen).toHaveBeenCalledWith(entries[0], expect.anything());
	});

	it("signals only the directions with more board content", async () => {
		renderBoard();
		const board = screen.getByTestId("kanban-board");
		let width = 900;
		Object.defineProperties(board, {
			clientWidth: { get: () => width },
			scrollWidth: { value: 1500 },
		});
		async function scrollTo(left: number, earlier: boolean, later: boolean) {
			board.scrollLeft = left;
			fireEvent.scroll(board);
			await waitFor(() => {
				expect(board.hasAttribute("data-more-left")).toBe(earlier);
				expect(board.hasAttribute("data-more-right")).toBe(later);
			});
		}
		await scrollTo(0, false, true);
		await scrollTo(300, true, true);
		await scrollTo(599.75, true, false);
		width = 1500;
		await scrollTo(0, false, false);
	});

	it("hides board and column scrollbars without disabling scrolling", () => {
		renderBoard({ columnOrder: ["", "Doing"] });
		const board = screen.getByTestId("kanban-board");
		expect(board).toHaveClass("kanban-scroll", "overflow-x-auto");
		expect(
			screen
				.getAllByTestId("kanban-column")
				.map((column) => column.dataset.kanbanColumn),
		).toEqual(["", "Doing"]);
	});

	it.each([
		{
			locale: "en" as const,
			board: "Kanban grouped by status",
			doing: "Doing, 2 notes",
			noValue: "No value, 1 note",
			column: "column",
			card: "Gamma",
			cardRole: "card",
		},
		{
			locale: "it-IT" as const,
			board: "Kanban raggruppato per status",
			doing: "Doing, 1 nota",
			noValue: "Nessun valore, 1 nota",
			column: "colonna",
			card: "Alpha",
			cardRole: "scheda",
		},
	])("announces the board, columns and cards in $locale", (expected) => {
		const boardEntries =
			expected.locale === "en"
				? [
						...entries,
						makeEntry({ path: "/vault/c.md", title: "Gamma", status: "Doing" }),
					]
				: entries;
		renderBoard({
			locale: expected.locale,
			entries: boardEntries,
			allEntries: boardEntries,
		});
		expect(screen.getByTestId("kanban-board")).toHaveAccessibleName(
			expected.board,
		);
		expect(
			screen.getByRole("region", { name: expected.doing }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("region", { name: expected.noValue }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Doing" })).toHaveAttribute(
			"aria-roledescription",
			expected.column,
		);
		expect(screen.getByRole("button", { name: expected.card })).toHaveAttribute(
			"aria-roledescription",
			expected.cardRole,
		);
	});

	it("collapses and hides a column from its header without touching any note", () => {
		const props = renderBoard();
		const doing = screen.getByRole("region", { name: "Doing, 1 note" });
		fireEvent.click(
			within(doing).getByRole("button", { name: "Collapse Doing" }),
		);
		expect(props.onToggleColumnCollapsed).toHaveBeenCalledWith("Doing");
		fireEvent.click(
			within(
				screen.getByRole("region", { name: "No value, 1 note" }),
			).getByRole("button", { name: "Hide No value" }),
		);
		expect(props.onToggleColumnHidden).toHaveBeenCalledWith("");
		expect(props.onMove).not.toHaveBeenCalled();
	});

	it("shows a collapsed column as a strip with its name and count that expands on click", () => {
		const props = renderBoard({ collapsedColumns: ["Doing"] });
		const doing = screen.getByRole("region", { name: "Doing, 1 note" });
		expect(doing).toHaveAttribute("data-collapsed", "true");
		expect(
			within(doing).queryByRole("button", { name: "Alpha" }),
		).not.toBeInTheDocument();
		const strip = within(doing).getByRole("button", { name: "Expand Doing" });
		expect(strip).toHaveTextContent("1Doing");
		expect(strip).toHaveAttribute("aria-roledescription", "column");
		fireEvent.click(strip);
		expect(props.onToggleColumnCollapsed).toHaveBeenCalledWith("Doing");
	});

	it("leaves hidden columns off the board and lists them with counts so they can be shown again", () => {
		const props = renderBoard({ hiddenColumns: ["", "Archived"] });
		expect(
			screen
				.getAllByTestId("kanban-column")
				.map((column) => column.dataset.kanbanColumn),
		).toEqual(["Doing"]);
		const hidden = screen.getByRole("region", { name: "Hidden columns" });
		const show = within(hidden).getByRole("button", { name: "Show No value" });
		expect(show).toHaveTextContent("No value1");
		expect(within(hidden).getAllByRole("button")).toHaveLength(1);
		fireEvent.click(show);
		expect(props.onToggleColumnHidden).toHaveBeenCalledWith("");
	});

	it("has no hidden columns list while every column is shown", () => {
		renderBoard();
		expect(
			screen.queryByTestId("kanban-hidden-columns"),
		).not.toBeInTheDocument();
	});
});
