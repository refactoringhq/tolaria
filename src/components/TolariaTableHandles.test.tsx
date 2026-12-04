import { fireEvent, render, screen } from "@testing-library/react";
import type { FC, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	editor: { setTextCursorPosition: vi.fn(), updateBlock: vi.fn() },
	state: { value: undefined as unknown },
	trackEvent: vi.fn(),
	webBuild: { value: false },
}));

type ItemProps = {
	checked?: boolean;
	children?: ReactNode;
	icon?: ReactNode;
	onClick?: () => void;
};

vi.mock("@blocknote/react", () => ({
	AddButton: ({ side }: { side: string }) => (
		<button type="button">add {side}</button>
	),
	DeleteButton: () => <button type="button">delete column</button>,
	TableHandle: ({
		orientation,
		tableHandleMenu: Menu,
	}: {
		orientation: string;
		tableHandleMenu: FC<{ orientation: string }>;
	}) => <Menu orientation={orientation} />,
	TableHandleMenu: ({ children }: { children?: ReactNode }) => (
		<div role="menu">{children ?? "default row menu"}</div>
	),
	TableHandlesController: ({
		tableHandle: Handle,
	}: {
		tableHandle: FC<{ hideOtherElements: () => void; orientation: string }>;
	}) => <Handle hideOtherElements={() => {}} orientation="column" />,
	useBlockNoteEditor: () => mocks.editor,
	useComponentsContext: () => ({
		Generic: {
			Menu: {
				Divider: () => <hr />,
				Item: ({ checked, children, onClick }: ItemProps) =>
					checked === undefined ? (
						<button type="button" role="menuitem" onClick={onClick}>
							{children}
						</button>
					) : (
						<button
							type="button"
							role="menuitemradio"
							aria-checked={checked}
							onClick={onClick}
						>
							{children}
						</button>
					),
			},
		},
	}),
	useExtensionState: () => mocks.state.value,
}));

vi.mock("@blocknote/core/extensions", () => ({
	TableHandlesExtension: Symbol("TableHandlesExtension"),
}));
vi.mock("../lib/telemetry", () => ({ trackEvent: mocks.trackEvent }));
vi.mock("../utils/webBuild", () => ({
	isWebBuild: () => mocks.webBuild.value,
}));

import {
	TolariaTableHandleMenu,
	TolariaTableHandlesController,
} from "./TolariaTableHandles";

function cell(text: string, textAlignment = "left") {
	return {
		type: "tableCell",
		content: [{ type: "text", text }],
		props: { colspan: 1, rowspan: 1, textAlignment },
	};
}

function tableBlock(secondColumnAlignment = "left") {
	return {
		id: "table-1",
		type: "table",
		content: {
			type: "tableContent",
			rows: [
				{ cells: [cell("A"), cell("B", secondColumnAlignment), cell("C")] },
				{ cells: [cell("1"), cell("2", secondColumnAlignment), cell("3")] },
			],
		},
	};
}

function updatedTexts(row: number): string[] {
	const [, { content }] = mocks.editor.updateBlock.mock.calls.at(-1) as [
		string,
		{
			content: {
				rows: Array<{ cells: Array<{ content: Array<{ text: string }> }> }>;
			};
		},
	];
	return (content.rows.at(row)?.cells ?? []).map(
		(item) => item.content.at(0)?.text ?? "",
	);
}

describe("TolariaTableHandleMenu", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.webBuild.value = false;
		mocks.state.value = { block: tableBlock(), colIndex: 1 };
	});

	it("keeps the default row menu", () => {
		render(<TolariaTableHandleMenu locale="en" orientation="row" />);
		expect(screen.getByRole("menu")).toHaveTextContent("default row menu");
	});

	it("aligns the column to the right and records the choice", () => {
		render(<TolariaTableHandlesController locale="en" />);
		expect(screen.getByText("delete column")).toBeInTheDocument();
		expect(
			screen.getByRole("menuitemradio", { name: "Align left" }),
		).toHaveAttribute("aria-checked", "true");

		fireEvent.click(screen.getByRole("menuitemradio", { name: "Align right" }));

		const [id, update] = mocks.editor.updateBlock.mock.calls[0];
		expect(id).toBe("table-1");
		expect(
			update.content.rows.map(
				(row: { cells: Array<{ props: { textAlignment: string } }> }) =>
					row.cells[1].props.textAlignment,
			),
		).toEqual(["right", "right"]);
		expect(mocks.editor.setTextCursorPosition).toHaveBeenCalledWith("table-1");
		expect(mocks.trackEvent).toHaveBeenCalledWith(
			"editor_table_column_aligned",
			{ alignment: "right" },
		);
	});

	it("marks the current alignment", () => {
		mocks.state.value = { block: tableBlock("center"), colIndex: 1 };
		render(<TolariaTableHandleMenu locale="en" orientation="column" />);
		expect(
			screen.getByRole("menuitemradio", { name: "Align center" }),
		).toHaveAttribute("aria-checked", "true");
	});

	it("moves the column left or right", () => {
		render(<TolariaTableHandleMenu locale="en" orientation="column" />);
		fireEvent.click(
			screen.getByRole("menuitem", { name: "Move column right" }),
		);
		expect(updatedTexts(0)).toEqual(["A", "C", "B"]);
		fireEvent.click(screen.getByRole("menuitem", { name: "Move column left" }));
		expect(updatedTexts(0)).toEqual(["B", "A", "C"]);
		expect(mocks.trackEvent).toHaveBeenCalledWith("editor_table_column_moved", {
			direction: "left",
		});
	});

	it("hides moves past the table edge", () => {
		mocks.state.value = { block: tableBlock(), colIndex: 0 };
		render(<TolariaTableHandleMenu locale="en" orientation="column" />);
		expect(
			screen.queryByRole("menuitem", { name: "Move column left" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("menuitem", { name: "Move column right" }),
		).toBeInTheDocument();
	});

	it("leaves the web app and non-table handles on the BlockNote items only", () => {
		mocks.webBuild.value = true;
		const { unmount } = render(
			<TolariaTableHandleMenu locale="en" orientation="column" />,
		);
		expect(
			screen.queryByRole("menuitemradio", { name: "Align right" }),
		).not.toBeInTheDocument();
		unmount();

		mocks.webBuild.value = false;
		mocks.state.value = undefined;
		render(<TolariaTableHandleMenu locale="en" orientation="column" />);
		expect(screen.getByText("add right")).toBeInTheDocument();
		expect(
			screen.queryByRole("menuitemradio", { name: "Align right" }),
		).not.toBeInTheDocument();
	});
});

describe("table column menu labels", () => {
	const catalogs = import.meta.glob<Record<string, string>>(
		"../lib/locales/*.json",
		{ eager: true, import: "default" },
	);
	it.each(Object.entries(catalogs))(
		"gives every column action its own label in %s",
		(_file, catalog) => {
			const entries = new Map(Object.entries(catalog));
			const labels = [
				"alignColumnLeft",
				"alignColumnCenter",
				"alignColumnRight",
				"moveColumnLeft",
				"moveColumnRight",
			].map((key) => entries.get(`editor.table.${key}`));
			expect(labels.every(Boolean)).toBe(true);
			expect(new Set(labels).size).toBe(labels.length);
		},
	);
});
