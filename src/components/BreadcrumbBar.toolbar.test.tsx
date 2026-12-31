import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BreadcrumbBar } from "./BreadcrumbBar";
import {
	baseEntry,
	defaultProps,
	enterBreadcrumbAction,
	expectOnlyBreadcrumbTooltip,
	mockBreadcrumbOverflow,
	movePointerBetweenBreadcrumbActions,
	openOverflowMenu,
	renderFavoriteAndOrganizedBreadcrumb,
} from "./BreadcrumbBar.testUtils";

describe("BreadcrumbBar — action buttons always right-aligned", () => {
	it("actions container has ml-auto so buttons are always right-aligned", () => {
		const { container } = render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} />,
		);
		const actions = container.querySelector(".breadcrumb-bar__actions");
		expect(actions).toBeInTheDocument();
		expect(actions).toHaveClass("ml-auto");
		expect(actions).toHaveStyle({ gap: "8px" });
	});

	it("keeps grouped action buttons evenly spaced", () => {
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				noteWidth="normal"
				onToggleNoteWidth={vi.fn()}
				onRevealFile={vi.fn()}
				onCopyFilePath={vi.fn()}
			/>,
		);

		const fileActionsGroup = screen
			.getByTestId("breadcrumb-reveal-file")
			.closest(".breadcrumb-bar__overflowable-action");
		expect(fileActionsGroup).toHaveClass("gap-2");
		const widthActionGroup = screen
			.getByRole("button", { name: "Switch to wide note width" })
			.closest(".breadcrumb-bar__overflowable-action");
		expect(widthActionGroup).toHaveClass("gap-2");
	});

	it("end-aligns toolbar action tooltips so zoomed windows keep them inside the right edge", async () => {
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onToggleFavorite={vi.fn()}
			/>,
		);

		act(() => {
			fireEvent.focus(screen.getByRole("button", { name: "Add to favorites" }));
		});

		const tooltip = await screen.findByRole("tooltip");
		expect(
			document.querySelector('[data-slot="tooltip-content"]'),
		).toHaveAttribute("data-align", "end");
		expect(tooltip).toHaveTextContent("Add to favorites");
	});

	it("updates the visible tooltip during a slide and ignores trailing moves from the previous icon", async () => {
		const { favoriteButton, organizedButton } =
			renderFavoriteAndOrganizedBreadcrumb();

		enterBreadcrumbAction(favoriteButton);
		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			"Add to favorites",
		);

		movePointerBetweenBreadcrumbActions(favoriteButton, organizedButton);
		act(() => {
			fireEvent.pointerMove(favoriteButton);
		});

		await expectOnlyBreadcrumbTooltip(
			"Set note as organized",
			"Add to favorites",
		);
	});

	it("lets the title use the free space before the fixed drag gap", () => {
		const { container } = render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} />,
		);

		expect(container.querySelector(".breadcrumb-bar__title")).toHaveClass(
			"flex-1",
		);
		expect(container.querySelector(".breadcrumb-bar__drag-spacer")).toHaveClass(
			"w-6",
			"shrink-0",
		);
		expect(
			container.querySelector(".breadcrumb-bar__drag-spacer"),
		).not.toHaveClass("flex-1");
	});

	it("does not render the unused backlinks or more-actions placeholders", () => {
		render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />);
		expect(
			screen.queryByRole("button", { name: "Backlinks are coming soon" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", {
				name: "More note actions are coming soon",
			}),
		).not.toBeInTheDocument();
	});

	it("keeps git diff first while placing archive and delete at the bottom", async () => {
		const restoreMeasurement = mockBreadcrumbOverflow();

		try {
			const { container } = render(
				<BreadcrumbBar
					entry={baseEntry}
					{...defaultProps}
					showDiffToggle
					noteWidth="normal"
					onToggleNoteWidth={vi.fn()}
					onRevealFile={vi.fn()}
					onCopyFilePath={vi.fn()}
					onArchive={vi.fn()}
					onDelete={vi.fn()}
				/>,
			);

			await waitFor(() => {
				expect(
					container.querySelector(".breadcrumb-bar__actions"),
				).toHaveAttribute("data-overflow-collapsed", "true");
			});

			const menu = await openOverflowMenu();
			const menuLabels = within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent);
			expect(menuLabels[0]).toBe("Git diff");
			expect(menuLabels.slice(-3)).toEqual([
				"Copy note deeplink",
				"Archive this note",
				"Delete this note",
			]);
		} finally {
			restoreMeasurement();
		}
	});

	it("does not duplicate visible lower-priority toolbar actions in the permanent overflow menu", async () => {
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				noteWidth="normal"
				onToggleNoteWidth={vi.fn()}
				onRevealFile={vi.fn()}
				onCopyFilePath={vi.fn()}
				onEnterNeighborhood={vi.fn()}
			/>,
		);

		const menu = await openOverflowMenu();
		expect(
			within(menu).queryByRole("menuitem", {
				name: "Switch to wide note width",
			}),
		).not.toBeInTheDocument();
		expect(
			within(menu).queryByRole("menuitem", { name: "Reveal in Finder" }),
		).not.toBeInTheDocument();
		expect(
			within(menu).queryByRole("menuitem", { name: "Copy file path" }),
		).not.toBeInTheDocument();
		expect(
			within(menu).queryByRole("menuitem", {
				name: "Open note's neighborhood",
			}),
		).not.toBeInTheDocument();
		expect(
			within(menu).getByRole("menuitem", { name: "Copy note deeplink" }),
		).toBeInTheDocument();
	});

	it("exposes lower-priority actions when overflow hides their toolbar buttons", async () => {
		const restoreMeasurement = mockBreadcrumbOverflow();

		try {
			const { container } = render(
				<BreadcrumbBar
					entry={baseEntry}
					{...defaultProps}
					noteWidth="normal"
					onToggleNoteWidth={vi.fn()}
					onRevealFile={vi.fn()}
					onCopyFilePath={vi.fn()}
					onEnterNeighborhood={vi.fn()}
				/>,
			);

			await waitFor(() => {
				expect(
					container.querySelector(".breadcrumb-bar__actions"),
				).toHaveAttribute("data-overflow-collapsed", "true");
			});

			const menu = await openOverflowMenu();
			expect(
				within(menu).getByRole("menuitem", {
					name: "Switch to wide note width",
				}),
			).toBeInTheDocument();
			expect(
				within(menu).getByRole("menuitem", { name: "Reveal in Finder" }),
			).toBeInTheDocument();
			expect(
				within(menu).getByRole("menuitem", { name: "Copy file path" }),
			).toBeInTheDocument();
			expect(
				within(menu).getByRole("menuitem", {
					name: "Open note's neighborhood",
				}),
			).toBeInTheDocument();
			expect(
				within(menu).getByRole("menuitem", { name: "Copy note deeplink" }),
			).toBeInTheDocument();
		} finally {
			restoreMeasurement();
		}
	});

	it("leaves out of the menu what the app cannot do with the file", async () => {
		const restoreMeasurement = mockBreadcrumbOverflow();

		try {
			const { container } = render(
				<BreadcrumbBar
					entry={baseEntry}
					{...defaultProps}
					noteWidth="normal"
					onToggleNoteWidth={vi.fn()}
				/>,
			);

			await waitFor(() => {
				expect(
					container.querySelector(".breadcrumb-bar__actions"),
				).toHaveAttribute("data-overflow-collapsed", "true");
			});

			const menu = within(await openOverflowMenu());
			expect(
				menu.getByRole("menuitem", { name: "Switch to wide note width" }),
			).toBeInTheDocument();
			for (const name of ["Reveal in Finder", "Copy file path"]) {
				expect(menu.queryByRole("menuitem", { name })).not.toBeInTheDocument();
			}
		} finally {
			restoreMeasurement();
		}
	});

	it("settles overflow measurement when collapsed layout would otherwise oscillate", () => {
		const restoreMeasurement = mockBreadcrumbOverflow({
			roomWhenCollapsed: true,
		});
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});

		try {
			expect(() => {
				render(
					<BreadcrumbBar
						entry={baseEntry}
						{...defaultProps}
						noteWidth="normal"
						onToggleNoteWidth={vi.fn()}
						onRevealFile={vi.fn()}
						onCopyFilePath={vi.fn()}
						onEnterNeighborhood={vi.fn()}
					/>,
				);
			}).not.toThrow();
		} finally {
			consoleError.mockRestore();
			restoreMeasurement();
		}
	});
});
