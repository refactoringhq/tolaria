import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatShortcutDisplay } from "../hooks/appCommandCatalog";
import {
	leaveHostedFront,
	openHostedFront,
} from "../lib/account/account.testUtils";
import { BreadcrumbBar } from "./BreadcrumbBar";
import {
	archivedEntry,
	baseEntry,
	defaultProps,
	expectOverflowMenuWaitsForClick,
	expectTooltip,
	openOverflowMenu,
	renderBreadcrumb,
} from "./BreadcrumbBar.testUtils";

const dragRegionMouseDown = vi.fn();

vi.mock("../hooks/useDragRegion", () => ({
	useDragRegion: () => ({ onMouseDown: dragRegionMouseDown }),
}));

type BreadcrumbTestProps = Partial<Parameters<typeof BreadcrumbBar>[0]>;

/** Renders the bar with `props`, opens the overflow menu and picks `name`. */
async function selectOverflowItem(
	props: BreadcrumbTestProps,
	name: string,
	entry = baseEntry,
) {
	render(<BreadcrumbBar entry={entry} {...defaultProps} {...props} />);
	const menu = await openOverflowMenu();
	fireEvent.click(within(menu).getByRole("menuitem", { name }));
}

describe("BreadcrumbBar — drag region", () => {
	it("forwards mousedown events to the shared drag-region hook", () => {
		const { container } = render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} />,
		);
		const breadcrumbHtml = container.querySelector(
			".breadcrumb-bar",
		) as HTMLElement;

		breadcrumbHtml.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true, button: 0 }),
		);

		expect(dragRegionMouseDown).toHaveBeenCalledOnce();
	});

	it("has data-tauri-drag-region on the container", () => {
		const { container } = render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} />,
		);
		const breadcrumbHtml = container.firstElementChild as HTMLElement;
		expect(breadcrumbHtml.hasAttribute("data-tauri-drag-region")).toBe(true);
	});

	it("marks the center spacer as a drag region", () => {
		const { container } = render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} />,
		);
		const spacer = container.querySelector(".breadcrumb-bar__drag-spacer");
		expect(spacer).toHaveAttribute("data-tauri-drag-region");
		expect(spacer).toHaveAttribute("aria-hidden", "true");
	});
});

describe("BreadcrumbBar — delete", () => {
	it("waits for a completed pointer click before opening the overflow menu", async () => {
		render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} onDelete={vi.fn()} />,
		);

		const menu = await expectOverflowMenuWaitsForClick();

		expect(
			within(menu).getByRole("menuitem", { name: "Delete this note" }),
		).toBeInTheDocument();
	});

	it("opens from the keyboard and dismisses with Escape", async () => {
		render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} onDelete={vi.fn()} />,
		);
		const trigger = screen.getByRole("button", { name: "More note actions" });

		fireEvent.keyDown(trigger, { key: "Enter" });
		const menu = await screen.findByRole("menu");
		fireEvent.keyDown(menu, { key: "Escape" });

		await waitFor(() => {
			expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		});
	});

	it("shows delete in the overflow menu", async () => {
		render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} onDelete={vi.fn()} />,
		);
		const menu = await openOverflowMenu();
		expect(
			within(menu).getByRole("menuitem", { name: "Delete this note" }),
		).toBeInTheDocument();
	});

	it("calls onDelete from the overflow menu", async () => {
		const onDelete = vi.fn();
		await selectOverflowItem({ onDelete }, "Delete this note");
		expect(onDelete).toHaveBeenCalledOnce();
	});
});

describe("BreadcrumbBar — archive/unarchive", () => {
	it.each([
		[baseEntry, "Archive this note", "Restore this archived note"],
		[archivedEntry, "Restore this archived note", "Archive this note"],
	])(
		"offers the one archive action that fits the note",
		async (entry, shown, hidden) => {
			render(
				<BreadcrumbBar
					entry={entry}
					{...defaultProps}
					onArchive={vi.fn()}
					onUnarchive={vi.fn()}
				/>,
			);
			const menu = {
				container: await openOverflowMenu(),
				role: "menuitem" as const,
			};
			expectNamed(menu, [shown], true);
			expectNamed(menu, [hidden], false);
		},
	);

	it("calls onArchive from the overflow menu", async () => {
		const onArchive = vi.fn();
		await selectOverflowItem({ onArchive }, "Archive this note");
		expect(onArchive).toHaveBeenCalledOnce();
	});

	it("calls onUnarchive from the overflow menu", async () => {
		const onUnarchive = vi.fn();
		await selectOverflowItem(
			{ onUnarchive },
			"Restore this archived note",
			archivedEntry,
		);
		expect(onUnarchive).toHaveBeenCalledOnce();
	});
});

describe("BreadcrumbBar — file actions", () => {
	afterEach(leaveHostedFront);

	it.each([
		["onRevealFile", "Reveal in Finder"],
		["onCopyFilePath", "Copy file path"],
	] as const)("%s runs from the breadcrumb toolbar", (handler, name) => {
		const action = vi.fn();
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				{...{ [handler]: action }}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name }));

		expect(action).toHaveBeenCalledWith("/vault/note/test.md");
	});

	it("copies the current note deep link from the overflow menu", async () => {
		const onCopyDeepLink = vi.fn();
		await selectOverflowItem({ onCopyDeepLink }, "Copy note deeplink");
		expect(onCopyDeepLink).toHaveBeenCalledWith(baseEntry);
	});

	it("offers the note's web address instead of a deep link in a browser", async () => {
		openHostedFront("/");
		const onCopyDeepLink = vi.fn();
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onCopyDeepLink={onCopyDeepLink}
			/>,
		);

		const menu = await openOverflowMenu();
		expect(
			within(menu).queryByRole("menuitem", { name: "Copy note deeplink" }),
		).not.toBeInTheDocument();
		fireEvent.click(within(menu).getByRole("menuitem", { name: "Copy link" }));

		expect(onCopyDeepLink).toHaveBeenCalledWith(baseEntry);
	});

	it("copies the current note git URL from the overflow menu when available", async () => {
		const onCopyGitUrl = vi.fn();
		await selectOverflowItem({ onCopyGitUrl }, "Copy git URL");
		expect(onCopyGitUrl).toHaveBeenCalledWith(baseEntry);
	});

	it("does not show the note git URL action without a remote-backed handler", async () => {
		render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />);

		const menu = await openOverflowMenu();

		expect(
			within(menu).queryByRole("menuitem", { name: "Copy git URL" }),
		).not.toBeInTheDocument();
	});

	it("exports the current note as PDF from the overflow menu", async () => {
		const onExportPdf = vi.fn();
		await selectOverflowItem({ onExportPdf }, "Export note as PDF");
		expect(onExportPdf).toHaveBeenCalledOnce();
	});

	it("lists Word and Textbundle export right under PDF", async () => {
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onExportPdf={vi.fn()}
				onExportDocument={vi.fn()}
			/>,
		);

		const labels = within(await openOverflowMenu())
			.getAllByRole("menuitem")
			.map((item) => item.textContent);
		const pdfIndex = labels.indexOf("Export note as PDF");
		expect(labels.slice(pdfIndex, pdfIndex + 3)).toEqual([
			"Export note as PDF",
			"Export note as Word",
			"Export note as Textbundle",
		]);
	});

	it.each([
		["Export note as Word", "docx"],
		["Export note as Textbundle", "textbundle"],
	])("%s asks for the %s export", async (name, format) => {
		const onExportDocument = vi.fn();
		await selectOverflowItem({ onExportDocument }, name);
		expect(onExportDocument).toHaveBeenCalledWith(format);
	});

	it("hides Word and Textbundle export when the exporter is unavailable", async () => {
		render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />);

		const menu = {
			container: await openOverflowMenu(),
			role: "menuitem" as const,
		};
		expectNamed(
			menu,
			["Export note as Word", "Export note as Textbundle"],
			false,
		);
	});
});

const standalonePageEntry = {
	path: "/vault/reports/status.html",
	filename: "status.html",
	title: "status.html",
	fileKind: "text" as const,
};

const allBreadcrumbActions = {
	noteWidth: "normal" as const,
	onArchive: vi.fn(),
	onCopyFilePath: vi.fn(),
	onDelete: vi.fn(),
	onEnterNeighborhood: vi.fn(),
	onExportPdf: vi.fn(),
	onExportDocument: vi.fn(),
	onRevealFile: vi.fn(),
	onToggleFavorite: vi.fn(),
	onToggleNoteWidth: vi.fn(),
	onToggleOrganized: vi.fn(),
	onToggleRaw: vi.fn(),
	onToggleTableOfContents: vi.fn(),
};

type RoleQuery = {
	container: HTMLElement;
	role: "button" | "menuitem";
};

/** Expects every named control of `role` inside `container` to be shown, or none of them. */
function expectNamed(
	{ container, role }: RoleQuery,
	names: string[],
	shown: boolean,
) {
	const found = names.filter(
		(name) => within(container).queryByRole(role, { name }) !== null,
	);
	expect(found).toEqual(shown ? names : []);
}

describe("BreadcrumbBar — standalone HTML actions", () => {
	it("keeps applicable file actions and hides Markdown-only actions", async () => {
		renderBreadcrumb(standalonePageEntry, allBreadcrumbActions);

		const toolbar = { container: document.body, role: "button" as const };
		expectNamed(
			toolbar,
			["Open the raw editor", "Reveal in Finder", "Copy file path"],
			true,
		);
		expectNamed(
			toolbar,
			[
				"Add to favorites",
				"Set note as organized",
				"Open note's neighborhood",
				"Switch to wide note width",
				"Open table of contents",
			],
			false,
		);

		const menu = {
			container: await openOverflowMenu(),
			role: "menuitem" as const,
		};
		expectNamed(menu, ["Export note as PDF", "Delete this note"], true);
		expectNamed(menu, ["Export note as Word", "Archive this note"], false);
	});
});

describe("BreadcrumbBar — organized shortcut hint", () => {
	it("shows Cmd+E on the organized toggle tooltip", async () => {
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onToggleOrganized={vi.fn()}
			/>,
		);
		await expectTooltip(
			screen.getByRole("button", { name: "Set note as organized" }),
			"Set note as organized",
			formatShortcutDisplay({ display: "⌘E" }),
		);
	});

	it("hides the organized toggle when the workflow is disabled", () => {
		render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />);
		expect(
			screen.queryByRole("button", { name: "Set note as organized" }),
		).not.toBeInTheDocument();
	});
});

describe("BreadcrumbBar — neighborhood action", () => {
	it("opens the current note's neighborhood from the map button", () => {
		const onEnterNeighborhood = vi.fn();
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onEnterNeighborhood={onEnterNeighborhood}
			/>,
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Open note's neighborhood" }),
		);

		expect(onEnterNeighborhood).toHaveBeenCalledWith(baseEntry);
	});

	it("uses the requested neighborhood tooltip copy", async () => {
		render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				onEnterNeighborhood={vi.fn()}
			/>,
		);

		await expectTooltip(
			screen.getByRole("button", { name: "Open note's neighborhood" }),
			"Open note's neighborhood",
		);
	});
});
