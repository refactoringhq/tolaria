import { FileText } from "@phosphor-icons/react";
import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildNoteListProps, makeEntry } from "../test-utils/noteListTestUtils";
import { NoteList } from "./NoteList";
import { TooltipProvider } from "./ui/tooltip";

vi.mock("../hooks/useTabManagement", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("../hooks/useTabManagement")>();
	return { ...actual, prefetchNoteContent: vi.fn() };
});

const interviewType = makeEntry({
	path: "/vault/interview.md",
	filename: "interview.md",
	title: "Interview",
	isA: "Type",
	color: "teal",
	icon: "microphone",
});

const interviewNote = makeEntry({
	path: "/vault/interview-with-maria-gutierrez.md",
	filename: "interview-with-maria-gutierrez.md",
	title: "Interview with Maria Gutierrez",
	isA: "Interview",
});

const vaultEntries = [interviewType, interviewNote];

function renderNoteList(overrides: Parameters<typeof buildNoteListProps>[0]) {
	const { props } = buildNoteListProps(overrides);
	return render(
		<TooltipProvider>
			<NoteList {...props} />
		</TooltipProvider>,
	);
}

function interviewNoteTypeIcon(): HTMLElement {
	const row = document.querySelector<HTMLElement>(
		`[data-note-path="${interviewNote.path}"]`,
	);
	if (!row) throw new Error("Interview note is not in the note list");
	return within(row).getByTestId("type-icon");
}

function glyphOf(icon: Element): string | null {
	return icon.querySelector("path")?.getAttribute("d") ?? null;
}

function defaultFileIconGlyph(): string | null {
	const { container, unmount } = render(<FileText />);
	const glyph = glyphOf(container);
	unmount();
	return glyph;
}

async function renderedTypeIcon() {
	const defaultGlyph = defaultFileIconGlyph();
	await waitFor(() => {
		const icon = interviewNoteTypeIcon();
		expect(icon).toHaveStyle({ color: "var(--accent-teal)" });
		expect(glyphOf(icon)).not.toBe(defaultGlyph);
	});
	const icon = interviewNoteTypeIcon();
	return { color: icon.style.color, glyph: glyphOf(icon) };
}

describe("NoteList type icons in a pinned view (TOL-517)", () => {
	it("keeps the vault type icon when the pinned view excludes the Type note", async () => {
		const unpinned = renderNoteList({ entries: vaultEntries });
		const unpinnedIcon = await renderedTypeIcon();
		unpinned.unmount();

		// A pinned view scopes the list to its matches; the Type note is not one of them.
		renderNoteList({ entries: [interviewNote], typeEntries: vaultEntries });
		const pinnedIcon = await renderedTypeIcon();

		expect(pinnedIcon).toEqual(unpinnedIcon);
	});

	it("keeps the type header on a type page while a view is pinned", () => {
		renderNoteList({
			entries: [interviewNote],
			typeEntries: vaultEntries,
			selection: { kind: "sectionGroup", type: "Interview" },
		});

		expect(screen.getByTestId("type-header-link")).toHaveTextContent(
			"Interview",
		);
	});
});
