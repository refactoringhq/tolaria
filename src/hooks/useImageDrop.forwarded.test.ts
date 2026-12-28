import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useImageDrop } from "./useImageDrop";

vi.mock("../mock-tauri", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/api/core", () => ({
	invoke: vi.fn().mockResolvedValue("/vault/attachments/photo.png"),
	convertFileSrc: (path: string) => path,
}));

function dropEvent(dataTransfer: { files: File[] }) {
	return Object.assign(new Event("drop", { bubbles: true, cancelable: true }), {
		dataTransfer,
	});
}

it("imports a drop forwarded by BlockNote only once and accepts a fresh drag of the same image", async () => {
	const container = document.createElement("div");
	const editor = container.appendChild(document.createElement("div"));
	const onImageUrl = vi.fn();
	const containerRef = { current: container };
	renderHook(() =>
		useImageDrop({ containerRef, onImageUrl, vaultPath: "/vault" }),
	);

	const files = [new File(["png"], "photo.png", { type: "image/png" })];
	const read = vi.fn().mockResolvedValue(new ArrayBuffer(3));
	Object.defineProperty(files[0], "arrayBuffer", { value: read });
	const transfer = { files };
	const original = dropEvent(transfer);
	// BlockNote forwards a margin drop during document capture, before the original reaches the container.
	act(() => {
		editor.dispatchEvent(dropEvent(transfer));
		container.dispatchEvent(original);
	});
	expect(original.defaultPrevented).toBe(true);
	expect(read).toHaveBeenCalledTimes(1);
	await waitFor(() => expect(onImageUrl).toHaveBeenCalledTimes(1));

	act(() => {
		editor.dispatchEvent(dropEvent({ files }));
	});
	await waitFor(() => expect(onImageUrl).toHaveBeenCalledTimes(2));
});
