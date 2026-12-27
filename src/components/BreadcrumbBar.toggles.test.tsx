import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatShortcutDisplay } from "../hooks/appCommandCatalog";
import { BreadcrumbBar } from "./BreadcrumbBar";
import {
	baseEntry,
	defaultProps,
	expectTooltip,
	mockBreadcrumbOverflow,
	openOverflowMenu,
	renderBreadcrumb,
} from "./BreadcrumbBar.testUtils";

describe("BreadcrumbBar — raw editor toggle", () => {
	it.each([
		{ state: "off", rawMode: false, label: "Open the raw editor" },
		{ state: "on", rawMode: true, label: "Return to the editor" },
	])(
		"says what the raw toggle does and calls it while the raw editor is $state",
		({ rawMode, label }) => {
			const onToggleRaw = vi.fn();
			renderBreadcrumb({}, { rawMode, onToggleRaw });
			fireEvent.click(screen.getByRole("button", { name: label }));
			expect(onToggleRaw).toHaveBeenCalledOnce();
		},
	);

	it("hides raw toggle when forceRawMode is true (non-markdown file)", () => {
		const onToggleRaw = vi.fn();
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				rawMode={true}
				onToggleRaw={onToggleRaw}
				forceRawMode={true}
			/>,
		);
		expect(
			screen.queryByRole("button", { name: "Open the raw editor" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Return to the editor" }),
		).not.toBeInTheDocument();
	});

	it("shows raw toggle when forceRawMode is false (markdown file)", () => {
		const onToggleRaw = vi.fn();
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				rawMode={false}
				onToggleRaw={onToggleRaw}
				forceRawMode={false}
			/>,
		);
		expect(
			screen.getByRole("button", { name: "Open the raw editor" }),
		).toBeInTheDocument();
	});
});

describe("BreadcrumbBar — note width toggle", () => {
	it.each([
		{ noteWidth: "normal", label: "Switch to wide note width" },
		{ noteWidth: "wide", label: "Switch to normal note width" },
	] as const)(
		"offers the other width while it is $noteWidth",
		({ noteWidth, label }) => {
			renderBreadcrumb({}, { noteWidth, onToggleNoteWidth: vi.fn() });

			expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
		},
	);

	it("calls onToggleNoteWidth when the width button is clicked", () => {
		const onToggleNoteWidth = vi.fn();
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				noteWidth="normal"
				onToggleNoteWidth={onToggleNoteWidth}
			/>,
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Switch to wide note width" }),
		);

		expect(onToggleNoteWidth).toHaveBeenCalledOnce();
	});
});

describe("BreadcrumbBar — AI panel toggle", () => {
	it("keeps the AI panel action out of the breadcrumb bar", () => {
		render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />);
		expect(
			screen.queryByRole("button", { name: "Open the AI panel" }),
		).not.toBeInTheDocument();
	});

	it("does not render the breadcrumb AI panel action when a toggle callback is available", () => {
		const onToggleAIChat = vi.fn();
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onToggleAIChat={onToggleAIChat}
			/>,
		);

		expect(
			screen.queryByRole("button", { name: "Open the AI panel" }),
		).not.toBeInTheDocument();
		expect(onToggleAIChat).not.toHaveBeenCalled();
	});
});

describe("BreadcrumbBar — table of contents toggle", () => {
	it("shows the table of contents action and calls the toggle handler", () => {
		const onToggleTableOfContents = vi.fn();
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onToggleTableOfContents={onToggleTableOfContents}
			/>,
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Open table of contents" }),
		);

		expect(onToggleTableOfContents).toHaveBeenCalledOnce();
	});

	it("uses the close label while the table of contents panel is active", () => {
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				showTableOfContents
				onToggleTableOfContents={vi.fn()}
			/>,
		);

		expect(
			screen.getByRole("button", { name: "Close table of contents" }),
		).toBeInTheDocument();
	});

	it("shows the table of contents shortcut in the button tooltip", async () => {
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onToggleTableOfContents={vi.fn()}
			/>,
		);
		await expectTooltip(
			screen.getByRole("button", { name: "Open table of contents" }),
			"Open table of contents",
			formatShortcutDisplay({ display: "⌘⇧T" }),
		);
	});

	it("offers the table of contents action from the overflow menu", async () => {
		const onToggleTableOfContents = vi.fn();
		const restoreMeasurement = mockBreadcrumbOverflow();

		try {
			const { container } = render(
				<BreadcrumbBar
					entry={baseEntry}
					{...defaultProps}
					onToggleTableOfContents={onToggleTableOfContents}
				/>,
			);

			await waitFor(() => {
				expect(
					container.querySelector(".breadcrumb-bar__actions"),
				).toHaveAttribute("data-overflow-collapsed", "true");
			});

			const menu = await openOverflowMenu();
			fireEvent.click(
				within(menu).getByRole("menuitem", { name: "Open table of contents" }),
			);

			expect(onToggleTableOfContents).toHaveBeenCalledOnce();
		} finally {
			restoreMeasurement();
		}
	});
});
