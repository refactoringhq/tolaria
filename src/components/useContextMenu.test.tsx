import { act, fireEvent, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useContextMenu } from "./useContextMenu";

function openMenu() {
	const hook = renderHook(() => useContextMenu<string>());
	const menu = document.createElement("div");
	document.body.appendChild(menu);
	hook.result.current.contextMenuRef.current = menu;
	act(() => hook.result.current.openContextMenuAt("note", { x: 4, y: 8 }));
	return { hook, menu };
}

describe("useContextMenu", () => {
	it("opens at the pointer and stops the native menu", () => {
		const { result } = renderHook(() => useContextMenu<string>());
		const event = {
			clientX: 12,
			clientY: 34,
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		};
		act(() => result.current.openContextMenuFromPointer("folder", event));
		expect(result.current.contextMenu).toEqual({
			target: "folder",
			pos: { x: 12, y: 34 },
		});
		expect(event.preventDefault).toHaveBeenCalled();
		expect(event.stopPropagation).toHaveBeenCalled();
	});

	it("closes on Escape", () => {
		const { hook } = openMenu();
		act(() => {
			fireEvent.keyDown(document, { key: "Escape" });
		});
		expect(hook.result.current.contextMenu).toBeNull();
	});

	it("stays open on a click inside and closes on a click outside", () => {
		const { hook, menu } = openMenu();
		act(() => {
			fireEvent.mouseDown(menu);
		});
		expect(hook.result.current.contextMenu?.target).toBe("note");
		act(() => {
			fireEvent.mouseDown(document.body);
		});
		expect(hook.result.current.contextMenu).toBeNull();
	});
});
