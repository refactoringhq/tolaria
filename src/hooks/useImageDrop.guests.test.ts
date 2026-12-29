import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import { useImageDrop } from "./useImageDrop";

// TOL-659: a guest of a note can't add files to the vault. Nothing they drop reaches the editor.

const uploadRemoteImage = vi.hoisted(() => vi.fn());
vi.mock("../lib/remoteAttachments", () => ({ uploadRemoteImage }));

const PHOTO = new File(["png"], "photo.png", { type: "image/png" });
const PLAN = new File(["pdf"], "plan.pdf", { type: "application/pdf" });

function dragEvent(type: string, files: File[]): DragEvent {
	const items = files.map((file) => ({ kind: "file", type: file.type }));
	const dataTransfer = { dropEffect: "none", files, items };
	return Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
		dataTransfer,
		relatedTarget: null,
	}) as unknown as DragEvent;
}

function openNote(scope: string) {
	resetVaultAccessForTests({
		kind: "shared",
		access: { subject: "u_ben", grants: [{ scope, role: "editor" }] },
	});
	const container = document.body.appendChild(document.createElement("div"));
	const editor = container.appendChild(document.createElement("div"));
	const editorsDrop = vi.fn();
	editor.addEventListener("drop", editorsDrop);
	const onImageImportError = vi.fn();
	const onImageUrl = vi.fn();
	const containerRef = { current: container };
	const { result } = renderHook(() =>
		useImageDrop({ containerRef, onImageImportError, onImageUrl }),
	);
	const send = (type: string, files: File[]) => {
		const event = dragEvent(type, files);
		act(() => void editor.dispatchEvent(event));
		return event;
	};
	return { editorsDrop, onImageImportError, onImageUrl, result, send };
}

beforeEach(() => {
	uploadRemoteImage.mockReset().mockResolvedValue("attachments/1-photo.png");
	Object.assign(window, {
		TOLARIA_REMOTE_URL: "https://vault.example",
		TOLARIA_REMOTE_TOKEN: "token-for-tests",
	});
});

afterEach(() => {
	document.body.replaceChildren();
	resetVaultAccessForTests();
	Reflect.deleteProperty(window, "TOLARIA_REMOTE_URL");
	Reflect.deleteProperty(window, "TOLARIA_REMOTE_TOKEN");
});

describe("what a guest drops on a note", () => {
	it.each([
		["a picture", [PHOTO]],
		["another file", [PLAN]],
		["several files", [PHOTO, PLAN, PHOTO]],
	])("refuses %s, and says it once", (_what, files) => {
		const note = openNote("trip.md");

		const drop = note.send("drop", files);

		expect(note.onImageImportError.mock.calls).toEqual([
			[{ kind: "files-refused" }],
		]);
		expect(drop.defaultPrevented).toBe(true);
		expect(note.editorsDrop).not.toHaveBeenCalled();
		expect(note.onImageUrl).not.toHaveBeenCalled();
		expect(uploadRemoteImage).not.toHaveBeenCalled();
	});

	it("doesn't invite them to drop a picture", () => {
		const note = openNote("trip.md");

		const over = note.send("dragover", [PHOTO]);

		expect(note.result.current.isDragOver).toBe(false);
		// Without it the browser would open the picture in place of the note.
		expect(over.defaultPrevented).toBe(true);
	});

	it("leaves a block they drag within the note to the editor", () => {
		const note = openNote("trip.md");

		note.send("drop", []);

		expect(note.editorsDrop).toHaveBeenCalledOnce();
		expect(note.onImageImportError).not.toHaveBeenCalled();
	});
});

describe("what a member of the vault drops on a note", () => {
	it("adds a picture, and leaves other files to the editor", async () => {
		const note = openNote("*");

		note.send("dragover", [PHOTO]);
		expect(note.result.current.isDragOver).toBe(true);
		note.send("drop", [PHOTO]);
		note.send("drop", [PLAN]);

		await vi.waitFor(() =>
			expect(note.onImageUrl).toHaveBeenCalledWith("attachments/1-photo.png"),
		);
		expect(note.editorsDrop).toHaveBeenCalledOnce();
		expect(note.onImageImportError).not.toHaveBeenCalled();
	});
});
