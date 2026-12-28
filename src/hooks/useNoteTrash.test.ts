import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveOwnVault,
	openOwnVault,
} from "../components/deleted-notes/deletedNotesView.testUtils";
import { deletedNote } from "../lib/deletedNotes/deletedNotes.testUtils";
import {
	showDeletedNote,
	shownDeletedNote,
} from "../lib/deletedNotes/deletedNotesStore";
import { resetDeletedNotesSupportForTests } from "../lib/deletedNotes/deletedNotesSupport";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import { trackEvent } from "../lib/telemetry";
import type { ToastContent } from "../lib/toastContent";
import { hasRemoteVault } from "../lib/vaultBackend";
import { makeEntry } from "../test-utils/noteListTestUtils";
import { useDeleteActions } from "./useDeleteActions";
import { type NoteTrashApp, useNoteTrash } from "./useNoteTrash";

/** The vault's files, by path, and those that can't be read at the moment. */
const { files, unreadable } = vi.hoisted(() => ({
	files: new Map<string, string>(),
	unreadable: new Set<string>(),
}));

vi.mock("../lib/telemetry", () => ({ trackEvent: vi.fn() }));
vi.mock("../lib/noteHistory/noteHistoryClient");
vi.mock("../lib/vaultBackend", () => ({
	hasRemoteVault: vi.fn(() => true),
	createVaultBackend: () => ({
		files: {
			read: async (path: string) => {
				const content = files.get(path);
				if (content === undefined || unreadable.has(path))
					throw new Error("not found");
				return { path, content, revision: "rev-1" };
			},
			write: async (path: string, content: string) => {
				const copyPath = path.replace(".md", " (conflict).md");
				const taken = files.has(path);
				files.set(taken ? copyPath : path, content);
				return taken ? { status: "conflict", copyPath } : { status: "saved" };
			},
			delete: async (paths: string[]) =>
				paths.filter((path) => files.delete(path)),
		},
	}),
}));

const VENUES = makeEntry({
	path: "workshops/venue-shortlist.md",
	filename: "venue-shortlist.md",
	title: "Venue shortlist",
});
const AGENDA = makeEntry({
	path: "agenda.md",
	filename: "agenda.md",
	title: "Agenda",
});
const PHOTO = makeEntry({ path: "workshops/room.png", title: "room.png" });

function openApp(changes: Partial<NoteTrashApp> = {}) {
	const app = {
		entries: [VENUES, AGENDA, PHOTO],
		openPath: VENUES.path,
		locale: "en" as const,
		flushNote: vi.fn(async () => undefined),
		putBackEntries: vi.fn(),
		openNote: vi.fn(),
		reloadVault: vi.fn(async () => []),
		reloadFolders: vi.fn(async () => []),
		onToast: vi.fn(),
		...changes,
	};
	const { result } = renderHook(() =>
		useDeleteActions({
			onDeselectNote: vi.fn(),
			removeEntry: vi.fn(),
			refreshModifiedFiles: async () => undefined,
			reloadVault: app.reloadVault,
			setToastMessage: app.onToast,
			trash: useNoteTrash(app),
		}),
	);
	const ask = async (paths: string[]) => {
		await act(async () => {
			if (paths.length === 1) await result.current.handleDeleteNote(paths[0]);
			else result.current.handleBulkDeletePermanently(paths);
		});
		return result.current.confirmDelete;
	};
	const deleteNotes = async (...paths: string[]) => {
		const question = await ask(paths);
		await act(async () => question?.onConfirm());
		app.reloadVault.mockClear();
		return vi.mocked(app.onToast).mock.lastCall?.[0] as ToastContent;
	};
	return { app, ask, deleteNotes };
}

async function pressAction(toast: ToastContent) {
	if (typeof toast === "string" || !toast.action)
		throw new Error("no action to press");
	const { run } = toast.action;
	await act(async () => run());
}

beforeEach(async () => {
	vi.mocked(hasRemoteVault).mockReturnValue(true);
	unreadable.clear();
	files.clear();
	for (const { path, title } of [VENUES, AGENDA, PHOTO])
		files.set(path, `# ${title}`);
	await openOwnVault();
	vi.mocked(trackEvent).mockClear();
});

afterEach(leaveOwnVault);

describe("the question before a deletion", () => {
	it("says that the note can be restored, and for how long", async () => {
		expect(await openApp().ask([VENUES.path])).toMatchObject({
			title: "Delete “Venue shortlist”?",
			message:
				"You can restore it from Recently deleted for the next 12 months.",
			confirmLabel: "Delete note",
			restorable: true,
		});
	});

	it("counts several notes", async () => {
		expect(await openApp().ask([VENUES.path, AGENDA.path])).toMatchObject({
			title: "Delete 2 notes?",
			confirmLabel: "Delete notes",
		});
	});

	it("stays final for files that aren't notes", async () => {
		const question = await openApp().ask([VENUES.path, PHOTO.path]);
		expect(question?.title).toBe("Delete 2 notes permanently?");
	});

	it("stays final where the server keeps nothing", async () => {
		resetDeletedNotesSupportForTests();
		vi.mocked(fetch).mockImplementation(async () =>
			Response.json({ capabilities: [] }),
		);
		const question = await openApp().ask([VENUES.path]);
		expect(question?.title).toBe("Delete permanently?");
	});

	it("stays final for somebody who can't restore anything", async () => {
		const grants = [{ scope: VENUES.path, role: "editor" as const }];
		resetVaultAccessForTests({
			kind: "shared",
			access: { subject: "u_iris", grants },
		});
		const question = await openApp().ask([VENUES.path]);
		expect(question?.title).toBe("Delete permanently?");
	});

	it("stays the desktop's own there", async () => {
		vi.mocked(hasRemoteVault).mockReturnValue(false);
		const question = await openApp().ask([VENUES.path]);
		expect(question?.title).toBe("Delete permanently?");
	});
});

describe("Undo after a deletion", () => {
	it("brings the note back where it was, and opens it again", async () => {
		const { app, deleteNotes } = openApp();
		const toast = await deleteNotes(VENUES.path);
		expect(files.has(VENUES.path)).toBe(false);
		expect(toast).toMatchObject({
			text: "“Venue shortlist” deleted",
			action: { label: "Undo" },
		});

		await pressAction(toast);

		expect(files.get(VENUES.path)).toBe("# Venue shortlist");
		expect(app.putBackEntries).toHaveBeenCalledWith([VENUES]);
		expect(app.openNote).toHaveBeenCalledWith(VENUES, "# Venue shortlist");
		expect(app.onToast).toHaveBeenLastCalledWith(
			"“Venue shortlist” is back in workshops",
		);
		expect(app.reloadVault).toHaveBeenCalledOnce();
		expect(app.reloadFolders).toHaveBeenCalledOnce();
		expect(trackEvent).toHaveBeenLastCalledWith("note_delete_undone", {
			count: 1,
		});
	});

	it("leaves the open note alone when another one was deleted", async () => {
		const { app, deleteNotes } = openApp({ openPath: AGENDA.path });
		await pressAction(await deleteNotes(VENUES.path));
		expect(app.putBackEntries).toHaveBeenCalledWith([VENUES]);
		expect(app.openNote).not.toHaveBeenCalled();
		expect(app.flushNote).not.toHaveBeenCalled();
	});

	it("brings several notes back", async () => {
		const { app, deleteNotes } = openApp();
		const toast = await deleteNotes(VENUES.path, AGENDA.path);
		expect(toast).toMatchObject({ text: "2 notes deleted" });

		await pressAction(toast);

		expect(files.get(AGENDA.path)).toBe("# Agenda");
		expect(app.putBackEntries).toHaveBeenCalledWith([VENUES, AGENDA]);
		expect(app.onToast).toHaveBeenLastCalledWith("2 notes are back");
	});

	it("opens a copy when something else took the note's place", async () => {
		const { app, deleteNotes } = openApp();
		const toast = await deleteNotes(VENUES.path);
		files.set(VENUES.path, "Another one");

		await pressAction(toast);

		expect(files.get(VENUES.path)).toBe("Another one");
		expect(app.openNote).toHaveBeenCalledWith(
			expect.objectContaining({
				path: "workshops/venue-shortlist (conflict).md",
			}),
			"# Venue shortlist",
		);
		expect(app.onToast).toHaveBeenLastCalledWith({
			text: "There is a note in its place now, so “Venue shortlist” is back as a copy.",
		});
	});

	it("closes the deleted note when it is the one that is back", async () => {
		const { deleteNotes } = openApp({ openPath: null });
		const toast = await deleteNotes(VENUES.path);
		act(() => showDeletedNote(deletedNote({ path: VENUES.path })));

		await pressAction(toast);

		expect(shownDeletedNote()).toBeNull();
	});

	it("saves what the editor still holds before the note goes", async () => {
		const flushNote = vi.fn(async () => {
			files.set(VENUES.path, "# Venue shortlist\n\nTyped just now");
		});
		const { deleteNotes } = openApp({ flushNote });
		await pressAction(await deleteNotes(VENUES.path));
		expect(files.get(VENUES.path)).toContain("Typed just now");
	});

	it("isn't offered when the text couldn't be read", async () => {
		unreadable.add(VENUES.path);
		const { deleteNotes } = openApp();
		expect(await deleteNotes(VENUES.path)).toEqual({
			text: "“Venue shortlist” deleted",
		});
	});
});
