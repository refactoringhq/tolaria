import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import { expect, vi } from "vitest";
import type { VaultEntry } from "../types";
import { BreadcrumbBar } from "./BreadcrumbBar";

export const baseEntry: VaultEntry = {
	path: "/vault/note/test.md",
	filename: "test.md",
	title: "Test Note",
	isA: "Note",
	aliases: [],
	belongsTo: [],
	relatedTo: [],
	status: null,
	archived: false,
	modifiedAt: 1700000000,
	createdAt: null,
	fileSize: 100,
	snippet: "",
	wordCount: 0,
	relationships: {},
	icon: null,
	color: null,
	order: null,
	outgoingLinks: [],
	template: null,
	sort: null,
	sidebarLabel: null,
	view: null,
	visible: null,
	properties: {},
	organized: false,
	favorite: false,
	favoriteIndex: null,
	listPropertiesDisplay: [],
	hasH1: false,
};

export const archivedEntry: VaultEntry = {
	...baseEntry,
	archived: true,
};

export const defaultProps = {
	wordCount: 100,
	showDiffToggle: false,
	diffMode: false,
	diffLoading: false,
	onToggleDiff: vi.fn(),
};

type BreadcrumbBarRenderProps = Omit<
	ComponentProps<typeof BreadcrumbBar>,
	"entry"
>;

function makeEntry(overrides: Partial<VaultEntry> = {}): VaultEntry {
	return { ...baseEntry, ...overrides };
}

export function renderBreadcrumb(
	entryOverrides: Partial<VaultEntry> = {},
	props: Partial<BreadcrumbBarRenderProps> = {},
) {
	const entry = makeEntry(entryOverrides);
	return {
		entry,
		...render(<BreadcrumbBar entry={entry} {...defaultProps} {...props} />),
	};
}

export function renderEditableFilenameBreadcrumb(
	entryOverrides: Partial<VaultEntry> = {},
	props: Partial<BreadcrumbBarRenderProps> = {},
) {
	const onRenameFilename = vi.fn();
	const result = renderBreadcrumb(entryOverrides, {
		...props,
		onRenameFilename,
	});
	return { ...result, onRenameFilename };
}

export function startFilenameRename() {
	fireEvent.doubleClick(screen.getByTestId("breadcrumb-filename-trigger"));
	return screen.getByTestId("breadcrumb-filename-input");
}

export function expectDisplayTitleState(
	entryOverrides: Partial<VaultEntry>,
	expected: { displayTitle: string | null; filenameStem: string },
	props: Partial<BreadcrumbBarRenderProps> = {},
) {
	renderEditableFilenameBreadcrumb(entryOverrides, props);

	if (expected.displayTitle) {
		expect(screen.getByTestId("breadcrumb-display-title")).toHaveTextContent(
			expected.displayTitle,
		);
	} else {
		expect(
			screen.queryByTestId("breadcrumb-display-title"),
		).not.toBeInTheDocument();
	}
	expect(screen.getByTestId("breadcrumb-filename-trigger")).toHaveTextContent(
		expected.filenameStem,
	);
}

export async function expectTooltip(trigger: HTMLElement, ...parts: string[]) {
	act(() => {
		fireEvent.focus(trigger);
	});
	const tooltip = await screen.findByRole("tooltip");
	for (const part of parts) {
		expect(tooltip).toHaveTextContent(part);
	}
	act(() => {
		fireEvent.blur(trigger);
	});
}

export function renderFavoriteAndOrganizedBreadcrumb() {
	renderBreadcrumb(
		{},
		{
			onToggleFavorite: vi.fn(),
			onToggleOrganized: vi.fn(),
		},
	);

	return {
		favoriteButton: screen.getByRole("button", { name: "Add to favorites" }),
		organizedButton: screen.getByRole("button", {
			name: "Set note as organized",
		}),
	};
}

export function enterBreadcrumbAction(button: HTMLElement) {
	act(() => {
		fireEvent.pointerEnter(button);
	});
}

export function movePointerBetweenBreadcrumbActions(
	from: HTMLElement,
	to: HTMLElement,
) {
	act(() => {
		fireEvent.pointerLeave(from);
		fireEvent.pointerEnter(to);
	});
}

export async function expectOnlyBreadcrumbTooltip(
	label: string,
	previousLabel?: string,
) {
	await waitFor(() => {
		const visibleTooltips = screen.getAllByRole("tooltip");
		expect(visibleTooltips).toHaveLength(1);
		expect(visibleTooltips[0]).toHaveTextContent(label);
		if (previousLabel) {
			expect(visibleTooltips[0]).not.toHaveTextContent(previousLabel);
		}
	});
}

export async function openOverflowMenu() {
	const trigger = screen.getByRole("button", { name: "More note actions" });
	fireEvent.pointerDown(trigger, {
		button: 0,
		ctrlKey: false,
		pointerType: "mouse",
	});
	fireEvent.mouseDown(trigger, { button: 0, ctrlKey: false });
	fireEvent.pointerUp(trigger, {
		button: 0,
		ctrlKey: false,
		pointerType: "mouse",
	});
	fireEvent.mouseUp(trigger, { button: 0, ctrlKey: false });
	fireEvent.click(trigger, { button: 0, ctrlKey: false });
	return screen.findByRole("menu");
}

export async function expectOverflowMenuWaitsForClick() {
	const trigger = screen.getByRole("button", { name: "More note actions" });

	fireEvent.pointerDown(trigger, {
		button: 0,
		ctrlKey: false,
		pointerType: "mouse",
	});
	expect(screen.queryByRole("menu")).not.toBeInTheDocument();

	fireEvent.pointerUp(trigger, {
		button: 0,
		ctrlKey: false,
		pointerType: "mouse",
	});
	fireEvent.click(trigger, { button: 0, ctrlKey: false, detail: 1 });
	return screen.findByRole("menu");
}

interface OverflowMock {
	/** Collapsing makes room again, so that measuring once more would undo it. */
	roomWhenCollapsed?: boolean;
}

/** More buttons than fit into the bar; the returned function measures for real again. */
export function mockBreadcrumbOverflow({
	roomWhenCollapsed = false,
}: OverflowMock = {}) {
	const isActions = (element: Element) =>
		element.classList.contains("breadcrumb-bar__actions");
	const hasRoom = (element: Element) =>
		roomWhenCollapsed &&
		element.getAttribute("data-overflow-collapsed") === "true";
	const elements = Object.getPrototypeOf(document.createElement("div"));
	const mocks = [
		vi
			.spyOn(globalThis, "requestAnimationFrame")
			.mockImplementation((callback) => {
				callback(0);
				return 1;
			}),
		vi.spyOn(globalThis, "cancelAnimationFrame").mockImplementation(() => {}),
		vi.spyOn(elements, "getBoundingClientRect").mockImplementation(function (
			this: Element,
		) {
			if (!isActions(this)) {
				return DOMRect.fromRect({ x: 0, y: 0, width: 500, height: 52 });
			}
			const x = hasRoom(this) ? 1000 : 200;
			return DOMRect.fromRect({ x, y: 0, width: 20, height: 52 });
		}),
		vi.spyOn(elements, "scrollWidth", "get").mockImplementation(function (
			this: Element,
		) {
			return isActions(this) ? 400 : 500;
		}),
	];
	return () => {
		for (const mock of mocks) mock.mockRestore();
	};
}
