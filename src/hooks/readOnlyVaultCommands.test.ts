import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ENDED,
	leaveHostedFront,
	NORA,
	openHostedFront,
} from "../lib/account/account.testUtils";
import { resetAccountForTests } from "../lib/account/accountStore";
import type { Account } from "../lib/account/accountTypes";
import {
	handleAppKeyboardEvent,
	type KeyboardActions,
} from "./appKeyboardShortcuts";
import { useCommandRegistry } from "./useCommandRegistry";
import { makeConfig } from "./useCommandRegistry.testUtils";

function openVaultOf(account: Account) {
	resetAccountForTests({ status: "ready", account });
}

function paletteIds(): string[] {
	const config = makeConfig();
	const { result } = renderHook(() => useCommandRegistry(config));
	return result.current.map(({ id }) => id);
}

/** Presses the shortcut that deletes the open note; true when the app took it. */
function pressDelete(onDeleteNote: () => void): boolean {
	const actions = {
		activeTabPathRef: { current: "/vault/budget.md" },
		onDeleteNote,
	} as unknown as KeyboardActions;
	const event = new KeyboardEvent("keydown", {
		cancelable: true,
		code: "Backspace",
		ctrlKey: true,
		key: "Backspace",
		metaKey: true,
	});
	handleAppKeyboardEvent(actions, event);
	return event.defaultPrevented;
}

describe("commands in the own vault", () => {
	beforeEach(() => openHostedFront());

	afterEach(() => {
		resetAccountForTests();
		leaveHostedFront();
	});

	it("change notes while the vault is paid for", () => {
		openVaultOf(NORA);
		const onDeleteNote = vi.fn();

		expect(paletteIds()).toEqual(
			expect.arrayContaining(["create-note", "delete-note", "save-note"]),
		);
		expect(pressDelete(onDeleteNote)).toBe(true);
		expect(onDeleteNote).toHaveBeenCalledWith("/vault/budget.md");
	});

	it("only read once the subscription has ended", () => {
		openVaultOf(ENDED);
		const onDeleteNote = vi.fn();
		const ids = paletteIds();

		expect(ids).toEqual(expect.arrayContaining(["search-notes", "go-all"]));
		expect(ids).not.toContain("create-note");
		expect(ids).not.toContain("delete-note");
		expect(ids).not.toContain("save-note");
		expect(pressDelete(onDeleteNote)).toBe(false);
		expect(onDeleteNote).not.toHaveBeenCalled();
	});
});
