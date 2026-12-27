import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	answerSharedNotes,
	BREAD,
	leaveSharedNotes,
	openAsGuest,
	shared,
} from "../components/shared-notes/sharedNotes.testUtils";
import { stubFront } from "../lib/account/account.testUtils";
import { getSharing } from "../lib/sharing/sharingStore";
import {
	checkVaultAccess,
	reportAccessDenied,
	resetVaultAccessForTests,
	type VaultAccessState,
} from "../lib/sharing/vaultAccess";
import { VAULT_ENTRIES_STALE_EVENT } from "../lib/vaultEntriesStale";
import { useTakenBackNote } from "./useTakenBackNote";

const CAKE = "recipes/cake.md";
const VAULT_URL = "https://front.test/vaults/v_1/v1/vault";

function given(...scopes: string[]): VaultAccessState {
	const grants = scopes.map((scope) => ({ scope, role: "editor" as const }));
	return { kind: "shared", access: { subject: "u_iris", grants } };
}

/** A guest with a note open, and what the page does about it. */
function open(path: string | null, access: VaultAccessState) {
	openAsGuest();
	resetVaultAccessForTests(access);
	const close = vi.fn();
	const reload = vi.fn();
	window.addEventListener(VAULT_ENTRIES_STALE_EVENT, reload);
	const { unmount } = renderHook(() => useTakenBackNote(path, close));
	stops.push(unmount, () =>
		window.removeEventListener(VAULT_ENTRIES_STALE_EVENT, reload),
	);
	return { close, reload };
}

const stops: (() => void)[] = [];

describe("the open note, once its owner stops sharing it (TOL-637)", () => {
	afterEach(async () => {
		for (const stop of stops.splice(0)) stop();
		await leaveSharedNotes();
	});

	it("closes, and the list is made anew without it", async () => {
		const kept = shared({ scope: CAKE, title: "Cake" });
		answerSharedNotes([kept]);
		const { close, reload } = open(BREAD, given(BREAD, CAKE));
		await act(() => checkVaultAccess());
		expect(close).not.toHaveBeenCalled();

		stubFront({
			[VAULT_URL]: () =>
				Response.json({
					access: {
						subject: "u_iris",
						grants: [{ scope: CAKE, role: "editor" }],
					},
				}),
			"/api/shares/incoming": () => Response.json({ shares: [kept] }),
			"/api/shares": () => Response.json({ vaultId: null, shares: [] }),
		});
		act(() => reportAccessDenied());

		await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
		expect(reload).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(getSharing().incoming).toEqual([kept]));
	});

	it.each<[string, string | null, VaultAccessState]>([
		["with no note open", null, given(CAKE)],
		["when nothing at all is left", BREAD, { kind: "revoked" }],
		["on the own vault", BREAD, { kind: "owner" }],
		["when the whole vault is shared", BREAD, given("*")],
	])("has nothing to do %s", async (_when, path, access) => {
		answerSharedNotes();
		const { close, reload } = open(path, access);
		await act(() => Promise.resolve());

		expect(close).not.toHaveBeenCalled();
		expect(reload).not.toHaveBeenCalled();
	});
});
