import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import {
	blockNoteCreation,
	renderEditor,
	resetEditorTestState,
} from "./Editor.helpers.test";

// TOL-659: a guest of a note can't add files to the vault, and is told so.

const uploadRemoteImage = vi.hoisted(() => vi.fn());
const importRemoteImagesToVault = vi.hoisted(() => vi.fn());
vi.mock("../lib/remoteAttachments", () => ({
	importRemoteImagesToVault,
	uploadRemoteImage,
}));

const REFUSAL =
	"Only people who can edit the whole vault can add images and other files.";
const PHOTO = new File(["png"], "photo.png", { type: "image/png" });

interface EditorOptions {
	uploadFile: (file: File) => Promise<unknown>;
	pasteHandler: (context: object) => boolean | undefined;
}

let onToast: ReturnType<typeof vi.fn>;

/** The editor of a note somebody was given with this role on this scope. */
function openNote(scope: string): EditorOptions {
	resetVaultAccessForTests({
		kind: "shared",
		access: { subject: "u_ben", grants: [{ scope, role: "editor" }] },
	});
	renderEditor({ onToast });
	return blockNoteCreation.options.at(-1) as EditorOptions;
}

/** What a clipboard holds, each text by its type. */
interface Copied {
	texts?: Record<string, string>;
	files?: File[];
}

function paste(options: EditorOptions, { texts = {}, files = [] }: Copied) {
	const byType = new Map(Object.entries(texts));
	const getData = (type: string) => byType.get(type) ?? "";
	const types = [...byType.keys()];
	const insert = vi.fn(() => true);
	const handled = options.pasteHandler({
		defaultPasteHandler: insert,
		editor: { document: [], pasteText: insert, updateBlock: vi.fn() },
		event: { clipboardData: { files, getData, types } },
	});
	return { handled, insert };
}

beforeEach(() => {
	resetEditorTestState();
	vi.clearAllMocks();
	onToast = vi.fn();
	Object.assign(window, {
		TOLARIA_REMOTE_URL: "https://vault.example",
		TOLARIA_REMOTE_TOKEN: "token-for-tests",
	});
});

afterEach(() => {
	resetVaultAccessForTests();
	Reflect.deleteProperty(window, "TOLARIA_REMOTE_URL");
	Reflect.deleteProperty(window, "TOLARIA_REMOTE_TOKEN");
});

describe("files in a note somebody was given", () => {
	it("tells a guest who picks an image, and uploads nothing", async () => {
		const editor = openNote("trip.md");

		await expect(editor.uploadFile(PHOTO)).rejects.toThrow();

		expect(onToast.mock.calls).toEqual([[REFUSAL]]);
		expect(uploadRemoteImage).not.toHaveBeenCalled();
	});

	it("puts nothing in the note when a guest pastes a picture", () => {
		const editor = openNote("trip.md");

		const { handled, insert } = paste(editor, { files: [PHOTO] });

		expect(handled).toBe(true);
		expect(insert).not.toHaveBeenCalled();
		expect(onToast.mock.calls).toEqual([[REFUSAL]]);
	});

	it("takes a guest's text, whose pictures stay on the web", () => {
		const editor = openNote("trip.md");

		const { insert } = paste(editor, {
			texts: {
				"text/html": '<p>A cat</p><img src="https://pictures.example/cat.png">',
				"text/plain": "A cat",
			},
		});

		expect(insert).toHaveBeenCalledOnce();
		expect(onToast.mock.calls).toEqual([[REFUSAL]]);
		expect(importRemoteImagesToVault).not.toHaveBeenCalled();
	});

	it("lets a member of the vault add images as before", async () => {
		uploadRemoteImage.mockResolvedValue("attachments/1-photo.png");
		const editor = openNote("*");

		const stored = await editor.uploadFile(PHOTO);

		expect(stored).toBe("attachments/1-photo.png");
		expect(onToast).not.toHaveBeenCalled();
	});
});
