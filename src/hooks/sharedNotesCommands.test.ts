import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
	setAccountCookie,
} from "../lib/account/account.testUtils";
import { resetSharedNotesReaderForTests } from "../lib/sharing/sharedNotesReader";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import {
	handleAppKeyboardEvent,
	type KeyboardActions,
} from "./appKeyboardShortcuts";
import { useCommandRegistry } from "./useCommandRegistry";
import { makeConfig } from "./useCommandRegistry.testUtils";

function readOneNote(path: string) {
	openHostedFront(path);
	setAccountCookie("u_iris");
	resetVaultAccessForTests({
		kind: "shared",
		access: {
			subject: "u_iris",
			grants: [{ scope: "spring.md", role: "editor" }],
		},
	});
}

function paletteIds(): string[] {
	const { result } = renderHook(() =>
		useCommandRegistry(makeConfig({ activeTabPath: "spring.md" })),
	);
	return result.current.map(({ id }) => id);
}

function press(key: string) {
	const actions = {
		activeTabPathRef: { current: "spring.md" },
		onCreateNote: vi.fn(),
		onQuickOpen: vi.fn(),
	} as unknown as KeyboardActions;
	const event = new KeyboardEvent("keydown", {
		bubbles: true,
		cancelable: true,
		key,
		metaKey: true,
	});
	handleAppKeyboardEvent(actions, event);
	return { actions, taken: event.defaultPrevented };
}

describe("commands for someone who reads single notes of someone else's vault", () => {
	afterEach(() => {
		leaveHostedFront();
		resetVaultAccessForTests();
		resetSharedNotesReaderForTests();
	});

	it("leaves the vault's commands out of the palette", () => {
		expect(paletteIds()).toEqual(
			expect.arrayContaining(["create-note", "delete-note", "save-note"]),
		);

		readOneNote("/vaults/v_1/?note=spring.md");
		const ids = paletteIds();

		expect(ids).toEqual(
			expect.arrayContaining(["save-note", "search-notes", "open-settings"]),
		);
		expect(ids).not.toContain("create-note");
		expect(ids).not.toContain("delete-note");
	});

	it("offers link visitors neither a search nor settings", () => {
		readOneNote("/links/l_1.sig/?note=spring.md");
		const ids = paletteIds();

		expect(ids).toContain("save-note");
		expect(ids).not.toContain("search-notes");
		expect(ids).not.toContain("open-settings");
	});

	it("gives the browser its own shortcuts back", () => {
		expect(press("n").taken).toBe(true);

		readOneNote("/vaults/v_1/?note=spring.md");
		const newNote = press("n");
		const quickOpen = press("p");

		expect(newNote.taken).toBe(false);
		expect(newNote.actions.onCreateNote).not.toHaveBeenCalled();
		expect(quickOpen.taken).toBe(true);
		expect(quickOpen.actions.onQuickOpen).toHaveBeenCalledOnce();
	});
});
