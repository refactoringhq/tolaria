import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	BREAD,
	leaveSharedNotes,
	openAsGuest,
	shared,
} from "../components/shared-notes/sharedNotes.testUtils";
import { stubFront } from "../lib/account/account.testUtils";
import {
	reportAccessDenied,
	resetVaultAccessForTests,
} from "../lib/sharing/vaultAccess";
import { VAULT_ENTRIES_STALE_EVENT } from "../lib/vaultEntriesStale";
import { makeEntry } from "../test-utils/noteListTestUtils";
import type { VaultEntry } from "../types";
import { clearNoteContentCache } from "./noteContentCache";
import { useMovedNote } from "./useMovedNote";
import { useTabManagement } from "./useTabManagement";
import { useTakenBackNote } from "./useTakenBackNote";

const RYE = "recipes/rye-bread.md";
const CAKE = "recipes/cake.md";
const FILES = "https://front.test/vaults/v_1/v1/files/";

type Places = Record<string, string>;

/** What the front gives to the guest: each share's id with the place of its note. */
function access(places: Places) {
	const grants = Object.entries(places).map(([id, scope]) => ({
		id,
		scope,
		role: "editor" as const,
	}));
	return { subject: "u_iris", grants };
}

function entry(path: string, title: string): VaultEntry {
	return makeEntry({ path, title, filename: path.split("/").pop() });
}

const NOTES = new Map([
	["bread", entry(BREAD, "Bread")],
	["cake", entry(CAKE, "Cake")],
]);

/** The front as it is after the owner's change: every note where its share says, and nowhere else. */
function ownerMoved(places: Places): void {
	const notes = Object.entries(places).map(([id, path]) => [
		`${FILES}${path}`,
		() => new Response(`# The ${id}`, { headers: { etag: `"${id}"` } }),
	]);
	stubFront({
		...Object.fromEntries(notes),
		"https://front.test/vaults/v_1/v1/vault": () =>
			Response.json({ access: access(places) }),
		"/api/shares/incoming": () => Response.json({ shares: [shared()] }),
		"/api/shares": () => Response.json({ vaultId: null, shares: [] }),
	});
}

/** The page of a guest who was given both notes, and what was open on it after every render. */
function openPage() {
	openAsGuest("editor");
	const places = { bread: BREAD, cake: CAKE };
	resetVaultAccessForTests({ kind: "shared", access: access(places) });
	ownerMoved(places);
	const reload = vi.fn();
	window.addEventListener(VAULT_ENTRIES_STALE_EVENT, reload);
	const shown: (string | null)[] = [];
	const { result, unmount } = renderHook(() => {
		const tabs = useTabManagement();
		useTakenBackNote(tabs.activeTabPath, tabs.closeAllTabs);
		useMovedNote(tabs, [...NOTES.values()]);
		shown.push(tabs.activeTabPath);
		return tabs;
	});
	stops.push(unmount, () =>
		window.removeEventListener(VAULT_ENTRIES_STALE_EVENT, reload),
	);
	const select = (note: string) =>
		act(async () =>
			result.current.handleSelectNote(NOTES.get(note) ?? makeEntry()),
		);
	return { result, reload, shown, select };
}

const stops: (() => void)[] = [];

describe("the open note, once its owner renames it (TOL-658)", () => {
	afterEach(async () => {
		for (const stop of stops.splice(0)) stop();
		clearNoteContentCache();
		await leaveSharedNotes();
	});

	it("is open at its new place, without having been gone in between", async () => {
		const { result, reload, select, shown } = openPage();
		await select("bread");
		shown.length = 0;

		ownerMoved({ bread: RYE, cake: CAKE });
		act(() => reportAccessDenied());
		await waitFor(() => expect(result.current.activeTabPath).toBe(RYE));

		await waitFor(() =>
			expect(result.current.tabs).toEqual([
				expect.objectContaining({
					content: "# The bread",
					entry: expect.objectContaining({
						path: RYE,
						filename: "rye-bread.md",
					}),
				}),
			]),
		);
		expect(shown).not.toContain(null);
		expect(reload).toHaveBeenCalledOnce();
	});

	it("is opened at its new place when it was on its way", async () => {
		const { result, select, shown } = openPage();
		ownerMoved({ bread: RYE, cake: CAKE });

		await select("bread");
		act(() => reportAccessDenied());

		await waitFor(() =>
			expect(result.current.tabs.map((tab) => tab.content)).toEqual([
				"# The bread",
			]),
		);
		expect(result.current.activeTabPath).toBe(RYE);
		expect(shown.at(-1)).toBe(RYE);
	});

	it("stays the same note when two of them swap their names", async () => {
		const { result, select } = openPage();
		await select("cake");
		await select("bread");

		ownerMoved({ bread: CAKE, cake: BREAD });
		act(() => reportAccessDenied());

		await waitFor(() => expect(result.current.activeTabPath).toBe(CAKE));
		await waitFor(() =>
			expect(result.current.tabs.at(0)?.content).toBe("# The bread"),
		);
	});

	it("closes when it is gone and another note has its place", async () => {
		const { result, reload, select } = openPage();
		await select("bread");

		ownerMoved({ cake: BREAD });
		act(() => reportAccessDenied());

		await waitFor(() => expect(result.current.activeTabPath).toBeNull());
		expect(result.current.tabs).toEqual([]);
		expect(reload).toHaveBeenCalledOnce();
	});

	it("stays open when another note of the list moved", async () => {
		const { result, reload, select } = openPage();
		await select("bread");

		ownerMoved({ bread: BREAD, cake: "desserts/cake.md" });
		act(() => reportAccessDenied());

		await waitFor(() => expect(reload).toHaveBeenCalledOnce());
		expect(result.current.activeTabPath).toBe(BREAD);
		expect(result.current.tabs).toHaveLength(1);
	});
});
