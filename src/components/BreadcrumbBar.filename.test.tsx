import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BreadcrumbBar } from "./BreadcrumbBar";
import {
	baseEntry,
	defaultProps,
	expectDisplayTitleState,
	renderBreadcrumb,
	renderEditableFilenameBreadcrumb,
	startFilenameRename,
} from "./BreadcrumbBar.testUtils";

describe("BreadcrumbBar — title in breadcrumb (always rendered, CSS-toggled)", () => {
	it("always renders title elements in the DOM", () => {
		render(<BreadcrumbBar entry={baseEntry} {...defaultProps} />);
		expect(screen.getByText("Note")).toBeInTheDocument();
		expect(screen.getByText("›")).toBeInTheDocument();
		expect(screen.getByText("test")).toBeInTheDocument();
	});

	it("shows the workspace initials label before the note type when workspace metadata is present", () => {
		renderBreadcrumb({
			isA: "Responsibility",
			workspace: {
				id: "brian",
				label: "Brian",
				alias: "brian",
				path: "/brian",
				shortLabel: "BR",
				color: "purple",
				icon: null,
				mounted: true,
				available: true,
				defaultForNewNotes: false,
			},
		});

		const workspaceLabel = screen.getByTestId("breadcrumb-workspace-label");
		const typeLabel = screen.getByText("Responsibility");
		expect(workspaceLabel).toHaveTextContent("BR");
		expect(workspaceLabel).toHaveAttribute("title", "Brian (brian)");
		expect(
			workspaceLabel.compareDocumentPosition(typeLabel) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it.each(["🚀", "cooking-pot"])(
		"does not render the note icon %s in the breadcrumb filename",
		(icon) => {
			renderBreadcrumb({ icon });
			expect(
				screen.getByTestId("breadcrumb-filename-trigger"),
			).toHaveTextContent(/^test$/);
			expect(
				screen.queryByTestId("breadcrumb-note-icon"),
			).not.toBeInTheDocument();
		},
	);

	it('falls back to "Note" when isA is null', () => {
		const entryNoType = { ...baseEntry, isA: null };
		render(<BreadcrumbBar entry={entryNoType} {...defaultProps} />);
		expect(screen.getByText("Note")).toBeInTheDocument();
	});

	it("separator visibility is controlled by data-title-hidden while using the shared border chrome", () => {
		const { container } = render(
			<BreadcrumbBar entry={baseEntry} {...defaultProps} />,
		);
		expect(container.querySelector(".breadcrumb-bar")).toHaveClass(
			"border-b",
			"border-transparent",
		);
		expect(container.querySelector(".breadcrumb-bar")).toHaveAttribute(
			"data-title-hidden",
		);
	});

	it("keeps the breadcrumb title visible in raw mode", () => {
		const { container } = render(
			<BreadcrumbBar
				entry={baseEntry}
				{...defaultProps}
				rawMode
				onToggleRaw={vi.fn()}
			/>,
		);

		expect(container.querySelector(".breadcrumb-bar")).toHaveAttribute(
			"data-title-hidden",
		);
	});
});

describe("BreadcrumbBar — filename controls", () => {
	it("shows a legacy display title while keeping the filename visible", () => {
		expectDisplayTitleState(
			{
				title: "Reference Planning Notes",
				filename: "ref-570.md",
				hasH1: false,
			},
			{ displayTitle: "Reference Planning Notes", filenameStem: "ref-570" },
		);
	});

	it("uses opened content when stale metadata marks a legacy note as H1-titled", () => {
		expectDisplayTitleState(
			{
				title: "Reference Planning Notes",
				filename: "ref-570.md",
				hasH1: true,
			},
			{ displayTitle: "Reference Planning Notes", filenameStem: "ref-570" },
			{
				content:
					"---\ntitle: Reference Planning Notes\ntype: Note\n---\n\nBody without an H1.",
			},
		);
	});

	it("keeps content-derived H1 notes focused on the filename breadcrumb", () => {
		expectDisplayTitleState(
			{
				title: "Reference Planning Notes",
				filename: "manual-filename.md",
				hasH1: false,
			},
			{ displayTitle: null, filenameStem: "manual-filename" },
			{
				content:
					"---\ntitle: Reference Planning Notes\n---\n\n# Canonical H1\n\nBody.",
			},
		);
	});

	it("does not duplicate the display title when the filename already matches it", () => {
		expectDisplayTitleState(
			{
				title: "Reference Planning Notes",
				filename: "reference-planning-notes.md",
				hasH1: false,
			},
			{ displayTitle: null, filenameStem: "reference-planning-notes" },
		);
	});

	it("does not duplicate the display title when the filename matches with spaces", () => {
		expectDisplayTitleState(
			{
				title: "Reference Planning Notes",
				filename: "Reference Planning Notes.md",
				hasH1: false,
			},
			{ displayTitle: null, filenameStem: "Reference Planning Notes" },
		);
	});

	it("keeps H1-titled notes focused on the filename breadcrumb", () => {
		expectDisplayTitleState(
			{
				title: "Reference Planning Notes",
				filename: "manual-filename.md",
				hasH1: true,
			},
			{ displayTitle: null, filenameStem: "manual-filename" },
		);
	});

	it("shows the sync button when the filename diverges from the title slug", () => {
		renderEditableFilenameBreadcrumb({
			title: "Fresh Title",
			filename: "untitled-note-123.md",
		});
		expect(screen.getByTestId("breadcrumb-sync-button")).toBeInTheDocument();
	});

	it("hides the sync button when the filename already matches the title slug", () => {
		renderEditableFilenameBreadcrumb({
			title: "Test Note",
			filename: "test-note.md",
		});
		expect(
			screen.queryByTestId("breadcrumb-sync-button"),
		).not.toBeInTheDocument();
	});

	it("uses live content title state to hide stale entry-title sync actions", () => {
		renderEditableFilenameBreadcrumb(
			{ title: "Old Title", filename: "fresh-title.md", hasH1: false },
			{ content: "# Fresh Title\n\nBody" },
		);

		expect(
			screen.queryByTestId("breadcrumb-display-title"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByTestId("breadcrumb-sync-button"),
		).not.toBeInTheDocument();
	});

	it("uses the live H1 as the sync target while the entry title is stale", () => {
		const { entry, onRenameFilename } = renderEditableFilenameBreadcrumb(
			{ title: "Old Title", filename: "old-title.md", hasH1: false },
			{ content: "# Fresh Title\n\nBody" },
		);

		fireEvent.click(screen.getByTestId("breadcrumb-sync-button"));

		expect(onRenameFilename).toHaveBeenCalledWith(entry.path, "fresh-title");
	});

	it("clicking the sync button renames the file to the title slug", () => {
		const { entry, onRenameFilename } = renderEditableFilenameBreadcrumb({
			title: "Fresh Title",
			filename: "untitled-note-123.md",
		});

		fireEvent.click(screen.getByTestId("breadcrumb-sync-button"));

		expect(onRenameFilename).toHaveBeenCalledWith(entry.path, "fresh-title");
	});

	it("lets keyboard users press Enter on the filename to start editing", () => {
		renderEditableFilenameBreadcrumb();

		fireEvent.keyDown(screen.getByTestId("breadcrumb-filename-trigger"), {
			key: "Enter",
		});

		expect(screen.getByTestId("breadcrumb-filename-input")).toHaveValue("test");
	});

	it("double-clicking the filename enters edit mode and Enter confirms the rename", () => {
		const { entry, onRenameFilename } = renderEditableFilenameBreadcrumb();

		const input = startFilenameRename();
		fireEvent.change(input, { target: { value: "renamed-file" } });
		fireEvent.keyDown(input, { key: "Enter" });

		expect(onRenameFilename).toHaveBeenCalledWith(entry.path, "renamed-file");
	});

	it("pressing Escape while editing cancels the inline rename", () => {
		const { onRenameFilename } = renderEditableFilenameBreadcrumb();

		const input = startFilenameRename();
		fireEvent.change(input, { target: { value: "renamed-file" } });
		fireEvent.keyDown(input, { key: "Escape" });

		expect(onRenameFilename).not.toHaveBeenCalled();
		expect(
			screen.queryByTestId("breadcrumb-filename-input"),
		).not.toBeInTheDocument();
	});

	it("blur confirms the inline rename when the value changed", () => {
		const { entry, onRenameFilename } = renderEditableFilenameBreadcrumb();

		const input = startFilenameRename();
		fireEvent.change(input, { target: { value: "renamed-on-blur" } });
		fireEvent.blur(input);

		expect(onRenameFilename).toHaveBeenCalledWith(
			entry.path,
			"renamed-on-blur",
		);
	});
});
