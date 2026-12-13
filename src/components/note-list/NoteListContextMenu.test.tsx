import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useNoteListContextMenu } from "./NoteListContextMenu";

describe("useNoteListContextMenu", () => {
	it("keeps the row right-click handler stable when the caller passes new options", () => {
		const onDeletePaths = vi.fn();
		const { result, rerender } = renderHook(
			(options) => useNoteListContextMenu({ ...options }),
			{ initialProps: { onDeletePaths } },
		);
		const firstHandler = result.current.handleNoteContextMenu;
		rerender({ onDeletePaths });
		expect(result.current.handleNoteContextMenu).toBe(firstHandler);
	});
});
