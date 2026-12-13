import { describe, expect, it, vi } from "vitest";
import {
	createNoteCommandHandler,
	createNoteForSelection,
} from "./noteListCreate";

describe("createNoteCommandHandler", () => {
	it("creates the plain New Note inside the selected sidebar folder", () => {
		const createNote = vi.fn();
		createNoteCommandHandler(createNote, {
			kind: "folder",
			path: "projects/client-a",
			rootPath: "/vault",
		})();

		expect(createNote).toHaveBeenCalledWith(undefined, {
			creationPath: "cmd_n",
			folderPath: "projects/client-a",
			vaultPath: "/vault",
		});
	});

	it("gives the plain New Note the selected sidebar type and keeps it in the root folder", () => {
		const createNote = vi.fn();
		createNoteCommandHandler(createNote, {
			kind: "sectionGroup",
			type: "Project",
		})();

		expect(createNote).toHaveBeenCalledWith("Project", {
			creationPath: "cmd_n",
		});
	});

	it("creates the plain New Note in the root folder when no folder is selected, whatever note is open", () => {
		const createNote = vi.fn();
		createNoteCommandHandler(createNote, { kind: "filter", filter: "all" })();

		expect(createNote).toHaveBeenCalledWith(undefined, {
			creationPath: "cmd_n",
		});
	});

	it("matches the note list + button for the same folder selection", () => {
		const selection = { kind: "folder" as const, path: "projects" };
		const fromShortcut = vi.fn();
		const fromButton = vi.fn();
		createNoteCommandHandler(fromShortcut, selection)();
		createNoteForSelection(fromButton, selection);

		expect(fromShortcut.mock.calls[0][1].folderPath).toBe(
			fromButton.mock.calls[0][1].folderPath,
		);
	});

	it("passes explicit requests such as New Sheet through unchanged", () => {
		const createNote = vi.fn();
		const options = {
			creationPath: "cmd_sheet" as const,
			format: "sheet" as const,
		};
		createNoteCommandHandler(createNote, { kind: "folder", path: "projects" })(
			undefined,
			options,
		);

		expect(createNote).toHaveBeenCalledWith(undefined, options);
	});
});
