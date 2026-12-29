import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { executeAppCommand } from "../../hooks/appCommandDispatcher";
import { dispatchMenuEvent } from "../../hooks/useMenuEvents";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { BacklinkWorkspace } from "./BacklinkPreview";
import { BacklinksPanel } from "./BacklinksPanel";

const entry = makeEntry({
	title: "Why This is Underestimated",
	path: "/vault/source.md",
});
const original =
	"---\ntype: Note\n---\n# Why This is Underestimated\n\nA sentence about [[Reflection]].";
const { read, saveNote } = vi.hoisted(() => ({
	read: vi.fn(),
	saveNote: vi.fn(),
}));
vi.mock("../../lib/vaultBackend", () => ({
	createVaultBackend: () => ({ files: { read } }),
}));
vi.mock("../../hooks/useSaveNote", () => ({
	useSaveNote: () => ({ saveNote }),
}));

async function preview() {
	read.mockReset().mockResolvedValue({ content: original });
	saveNote.mockReset();
	const navigate = vi.fn();
	render(
		<BacklinkWorkspace.Provider
			value={{
				root: "/vault",
				writable: ["/vault"],
				unsaved: new Set(),
				saved: vi.fn(),
			}}
		>
			<BacklinksPanel
				backlinks={[{ entry, context: null }]}
				onNavigate={navigate}
			/>
		</BacklinkWorkspace.Provider>,
	);
	const link = screen.getByRole("button", { name: entry.title });
	fireEvent.mouseEnter(link);
	await screen.findByText(/A sentence about/);
	return { link, navigate };
}

it("previews without writing or navigating and preserves the ordinary click", async () => {
	const { link, navigate } = await preview();
	fireEvent.mouseLeave(link);
	await waitFor(() =>
		expect(screen.queryByText(/A sentence about/)).toBeNull(),
	);
	expect(saveNote).not.toHaveBeenCalled();
	expect(navigate).not.toHaveBeenCalled();
	fireEvent.click(link);
	expect(navigate).toHaveBeenCalledWith(entry.title);
});

it("edits only the source body with Ctrl+E and keeps its metadata", async () => {
	const { link } = await preview();
	fireEvent.keyDown(window, { key: "e", ctrlKey: true });
	fireEvent.mouseLeave(link);
	const field = screen.getByRole("textbox");
	expect(document.body).not.toHaveAttribute("data-scroll-locked");
	expect(field).toHaveValue(
		"# Why This is Underestimated\n\nA sentence about [[Reflection]].",
	);
	fireEvent.change(field, { target: { value: "A changed sentence." } });
	fireEvent.click(screen.getByText("Save"));
	await waitFor(() =>
		expect(saveNote).toHaveBeenCalledWith(
			entry.path,
			"---\ntype: Note\n---\nA changed sentence.",
		),
	);
});

it("keeps the middle-click draft when the source changes on disk", async () => {
	const { link } = await preview();
	fireEvent.mouseDown(link, { button: 1 });
	fireEvent.change(screen.getByRole("textbox"), {
		target: { value: "New sentence" },
	});
	read.mockResolvedValue({ content: "External change" });
	fireEvent.click(screen.getByText("Save"));
	await screen.findByRole("alert");
	expect(saveNote).not.toHaveBeenCalled();
	expect(screen.getByRole("textbox")).toHaveValue("New sentence");
});

it("routes native Ctrl+E and Save to the preview and restores Organize after closing", async () => {
	const handlers = {
		activeTabPath: "/vault/reflection.md",
		activeTabPathRef: { current: "/vault/reflection.md" },
		onToggleOrganized: vi.fn(),
		onSave: vi.fn(),
		onSetViewMode: vi.fn(),
		onCreateNote: vi.fn(),
		onQuickOpen: vi.fn(),
		onOpenSettings: vi.fn(),
		onToggleInspector: vi.fn(),
		onCommandPalette: vi.fn(),
		onZoomIn: vi.fn(),
		onZoomOut: vi.fn(),
		onZoomReset: vi.fn(),
		onArchiveNote: vi.fn(),
		onDeleteNote: vi.fn(),
		onPastePlainText: vi.fn(),
		onSearch: vi.fn(),
	};
	await preview();
	act(() => {
		executeAppCommand("note-toggle-organized", handlers, "renderer-keyboard");
	});
	expect(handlers.onToggleOrganized).not.toHaveBeenCalled();
	fireEvent.change(screen.getByRole("textbox"), {
		target: { value: "Edited source" },
	});
	act(() => dispatchMenuEvent("file-save", handlers));
	await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
	expect(handlers.onSave).not.toHaveBeenCalled();
	expect(saveNote).toHaveBeenCalledWith(
		entry.path,
		"---\ntype: Note\n---\nEdited source",
	);
	act(() => dispatchMenuEvent("note-toggle-organized", handlers));
	expect(handlers.onToggleOrganized).toHaveBeenCalledWith(
		handlers.activeTabPath,
	);
});
