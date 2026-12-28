import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NO_ACCOUNT,
	NORA,
	openHostedFront,
	stubFront,
} from "../lib/account/account.testUtils";
import { resetAccountForTests } from "../lib/account/accountStore";
import type { Account, NamedPerson } from "../lib/account/accountTypes";
import { AFTER_STARTUP_MS } from "../lib/account/freshness";
import { resetVaultDescriptionForTests } from "../lib/account/vaultDescription";
import { resetDeletedNotesSupportForTests } from "../lib/deletedNotes/deletedNotesSupport";
import {
	resetVaultAccessForTests,
	type VaultAccessState,
} from "../lib/sharing/vaultAccess";
import {
	useDeletedNotesOffered,
	useDeletionPeople,
	useFolderDeletionHint,
} from "./useDeletedNotes";

const SERVED = "https://front.test/v1/vault";
const TOMAS: NamedPerson = {
	userId: "u_tomas",
	name: "Tomas Weber",
	email: "tomas@example.com",
	github: null,
};

function resetAll(): void {
	resetDeletedNotesSupportForTests();
	resetVaultDescriptionForTests();
	resetVaultAccessForTests();
	resetAccountForTests();
}

function logIn(account: Account): void {
	resetAccountForTests({ status: "ready", account });
}

function shared(role: "viewer" | "editor", scope: string): VaultAccessState {
	return {
		kind: "shared",
		access: { subject: "u_nora", grants: [{ scope, role }] },
	};
}

beforeEach(() => {
	resetAll();
	openHostedFront();
});

afterEach(() => {
	vi.useRealTimers();
	leaveHostedFront();
	resetAll();
});

describe("who gets deleted notes back", () => {
	async function offered(access: VaultAccessState, ...capabilities: string[]) {
		vi.useFakeTimers();
		const fetch = stubFront({
			[SERVED]: () => Response.json({ capabilities }),
		});
		resetVaultAccessForTests(access);
		const { result } = renderHook(() => useDeletedNotesOffered());
		expect(result.current).toBe(false);
		await act(() => vi.advanceTimersByTimeAsync(AFTER_STARTUP_MS));
		const asked = fetch.mock.calls.filter(([address]) => address === SERVED);
		return { offered: result.current, asked: asked.length };
	}

	it.each<[string, VaultAccessState]>([
		["the owner", { kind: "owner" }],
		["a member who may edit the vault", shared("editor", "*")],
	])("%s, when the server keeps them", async (_, access) => {
		expect(await offered(access, "history.deleted")).toEqual({
			offered: true,
			asked: 1,
		});
	});

	it("nobody on a server without them", async () => {
		expect(await offered({ kind: "owner" }, "history.note")).toMatchObject({
			offered: false,
		});
	});

	it.each<[string, VaultAccessState]>([
		["a member who may only view", shared("viewer", "*")],
		["the guest of a single note", shared("editor", "plan.md")],
		["the owner after the subscription ended", { kind: "locked" }],
		["somebody the vault was taken from", { kind: "revoked" }],
	])("not %s, for whom the server isn't asked", async (_, access) => {
		expect(await offered(access, "history.deleted")).toEqual({
			offered: false,
			asked: 0,
		});
	});
});

describe("the question before deleting a folder", () => {
	async function hint(...capabilities: string[]) {
		vi.useFakeTimers();
		stubFront({
			[SERVED]: () => Response.json({ capabilities }),
			"/api/account": () => Response.json(NORA),
		});
		logIn(NORA);
		const { result } = renderHook(() => useFolderDeletionHint("en"));
		await act(() => vi.advanceTimersByTimeAsync(AFTER_STARTUP_MS));
		return result.current;
	}

	it("says how long its notes can be restored", async () => {
		expect(await hint("history.deleted")).toBe(
			"You can restore its notes from Recently deleted for the next 12 months. Other files in it are gone for good.",
		);
	});

	it("stays the final one on a server that keeps no deleted notes", async () => {
		expect(await hint("history.note")).toBeUndefined();
	});
});

describe("whose names the list shows", () => {
	it("calls the owner of the own vault “you”", () => {
		logIn(NORA);
		const { result } = renderHook(() => useDeletionPeople());
		expect(result.current).toEqual({ me: "Nora Lindqvist", owner: "me" });
	});

	it("names the owner of somebody else's vault", async () => {
		logIn(NORA);
		openHostedFront("/vaults/v_9/");
		stubFront({
			"/api/vaults/v_9": () =>
				Response.json({ vault: { id: "v_9", name: "Garden" }, owner: TOMAS }),
		});
		const { result } = renderHook(() => useDeletionPeople());

		expect(result.current).toEqual({ me: "Nora Lindqvist", owner: null });
		await waitFor(() =>
			expect(result.current.owner).toEqual({ name: "Tomas Weber" }),
		);
	});

	it("knows the own vault under its shared address, too", async () => {
		logIn(NORA);
		openHostedFront("/vaults/v_nora/");
		const owner = { ...TOMAS, userId: "u_nora" };
		stubFront({
			"/api/vaults/v_nora": () =>
				Response.json({ vault: { id: "v_nora", name: "Garden" }, owner }),
		});
		const { result } = renderHook(() => useDeletionPeople());
		await waitFor(() => expect(result.current.owner).toBe("me"));
	});

	it("names nobody where there are no accounts", () => {
		logIn(NO_ACCOUNT);
		const { result } = renderHook(() => useDeletionPeople());
		expect(result.current).toEqual({ me: null, owner: null });
	});
});
