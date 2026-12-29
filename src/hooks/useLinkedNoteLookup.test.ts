import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import type { VaultEntry } from "../types";
import { useLinkedNoteLookup } from "./useLinkedNoteLookup";

const offline = vi.hoisted(() => ({ isWebDisconnected: vi.fn(() => false) }));
vi.mock("../lib/offline/offlineMode", () => offline);

const NEW_NOTE = { path: "people/ada.md" } as VaultEntry;
const NOT_LOADED = { text: "The note couldn’t be loaded." };

const reloadVault = vi.fn(async () => [NEW_NOTE]);
const setToastMessage = vi.fn();

function lookUp(notePath: string) {
	const options = { locale: "en" as const, reloadVault, setToastMessage };
	const { result } = renderHook(() =>
		useLinkedNoteLookup({ ...options, vaultPath: "" }),
	);
	return result.current(notePath);
}

describe("useLinkedNoteLookup (TOL-671)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		window.history.replaceState(null, "", "/");
		resetVaultAccessForTests();
	});

	it("finds a note that is newer than the remembered list", async () => {
		await expect(lookUp("people/ada.md")).resolves.toBe(NEW_NOTE);
		expect(setToastMessage).not.toHaveBeenCalled();
	});

	it("says that the note is missing when the server doesn't have it either", async () => {
		await expect(lookUp("people/gone.md")).resolves.toBeNull();
		expect(setToastMessage).toHaveBeenCalledExactlyOnceWith({
			text: '"gone.md" could not be opened because its file is missing or moved.',
		});
	});

	it("doesn't call a note missing when the server gave no answer", async () => {
		reloadVault.mockResolvedValueOnce([]);
		await expect(lookUp("people/ada.md")).resolves.toBeNull();
		expect(setToastMessage).toHaveBeenCalledExactlyOnceWith(NOT_LOADED);
	});

	it("doesn't take an older list for the answer while offline", async () => {
		offline.isWebDisconnected.mockReturnValueOnce(true);
		await expect(lookUp("people/ada.md")).resolves.toBeNull();
		expect(reloadVault).not.toHaveBeenCalled();
		expect(setToastMessage).toHaveBeenCalledExactlyOnceWith(NOT_LOADED);
	});

	it("leaves a single shared note to the editor, which says that it is gone (TOL-637)", async () => {
		window.history.replaceState(null, "", "/vaults/v_1/?note=gone.md");
		const grants = [{ scope: "gone.md", role: "viewer" as const }];
		const access = { subject: "u_iris", grants };
		resetVaultAccessForTests({ kind: "shared", access });
		await expect(lookUp("gone.md")).resolves.toBeNull();
		expect(reloadVault).not.toHaveBeenCalled();
		expect(setToastMessage).not.toHaveBeenCalled();
	});
});
