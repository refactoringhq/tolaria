import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ENDED,
	leaveHostedFront,
	NO_ACCOUNT,
	NORA,
	openHostedFront,
	stubFront,
} from "../lib/account/account.testUtils";
import {
	type AccountState,
	resetAccountForTests,
} from "../lib/account/accountStore";
import { AFTER_STARTUP_MS } from "../lib/account/freshness";
import { resetVaultDescriptionForTests } from "../lib/account/vaultDescription";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import {
	useCurrentVault,
	useEndedVault,
	useOwnVault,
	useShownVaultLabel,
} from "./useCurrentVault";

const LOGGED_IN: AccountState = { status: "ready", account: NORA };
const TOMAS = {
	userId: "u_tomas",
	name: "Tomas Weber",
	email: "tomas@example.com",
	github: null,
};
const SERVED = "https://front.test/v1/vault";

function shownLabel() {
	return renderHook(() => useShownVaultLabel("demo-vault-v2", "en")).result;
}

beforeEach(() => {
	openHostedFront();
	resetVaultDescriptionForTests();
	resetAccountForTests(LOGGED_IN);
});

afterEach(() => {
	vi.useRealTimers();
	leaveHostedFront();
	resetVaultDescriptionForTests();
	resetVaultAccessForTests();
	resetAccountForTests();
	vi.restoreAllMocks();
});

describe("the vault on screen", () => {
	it("is the own one from the account, whose server isn't asked", async () => {
		vi.useFakeTimers();
		const fetch = stubFront({ "/api/account": () => Response.json(NORA) });
		const { result } = renderHook(() => useCurrentVault());

		await act(() => vi.advanceTimersByTimeAsync(AFTER_STARTUP_MS));
		expect(result.current).toEqual({
			name: "Nora’s vault",
			owner: null,
			readOnly: null,
			historyMonths: 12,
		});
		expect(fetch.mock.calls.map(([address]) => address)).toEqual([
			"/api/account",
		]);
	});

	it("is someone else's under /vaults, with its owner", async () => {
		openHostedFront("/vaults/v_9/");
		stubFront({
			"/api/vaults/v_9": () =>
				Response.json({ vault: { id: "v_9", name: "Garden" }, owner: TOMAS }),
		});
		const { result } = renderHook(() => useCurrentVault());

		await waitFor(() =>
			expect(result.current).toEqual({
				name: "Garden",
				owner: TOMAS,
				readOnly: null,
				historyMonths: null,
			}),
		);
	});

	it("is named by its server for a visitor without an account", async () => {
		resetAccountForTests({ status: "ready", account: NO_ACCOUNT });
		stubFront({ [SERVED]: () => Response.json({ vault: { name: "Demo" } }) });
		const label = shownLabel();

		expect(label.current).toBe("Vault");
		await waitFor(() => expect(label.current).toBe("Demo"));
	});

	it("keeps the folder's own label on the desktop", () => {
		leaveHostedFront();
		resetAccountForTests();
		expect(shownLabel().current).toBe("demo-vault-v2");
	});
});

describe("a vault whose subscription has ended", () => {
	const UNTIL = Date.UTC(2027, 3, 23);

	it("is the own one as the account says", () => {
		const { result } = renderHook(() => useEndedVault());
		expect(result.current).toBeNull();

		act(() => resetAccountForTests({ status: "ready", account: ENDED }));
		const { result: ended } = renderHook(() => useEndedVault());
		expect(ended.current).toEqual({
			name: "Nora’s vault",
			owner: null,
			readOnly: { until: ENDED.billing?.deleteAfter },
			historyMonths: 12,
		});
	});

	it.each<[string, string, boolean]>([
		["for the members of a whole vault", "*", true],
		["for a guest, who knows nothing about the vault", "a.md", false],
	])("is someone else's: %s", async (_who, scope, told) => {
		openHostedFront("/vaults/v_9/");
		resetVaultAccessForTests({
			kind: "shared",
			access: { subject: "u_nora", grants: [{ scope, role: "viewer" }] },
		});
		const vault = { id: "v_9", name: "Garden" };
		const readOnly = { since: 1, until: UNTIL };
		stubFront({
			"/api/vaults/v_9": () => Response.json({ vault, owner: TOMAS, readOnly }),
		});
		const { result } = renderHook(() => ({
			ended: useEndedVault(),
			vault: useCurrentVault(),
		}));

		await waitFor(() => expect(result.current.vault).not.toBeNull());
		expect(result.current.ended).toEqual(told ? result.current.vault : null);
	});
});

describe("the own vault", () => {
	it.each<[string, string, AccountState, string | null]>([
		["on its own page", "/", LOGGED_IN, "v_nora"],
		["on someone else's page", "/vaults/v_9/", LOGGED_IN, null],
		[
			"after the session ended",
			"/",
			{ status: "logged_out", account: NORA },
			null,
		],
		[
			"for someone without one",
			"/",
			{ status: "ready", account: { ...NORA, vault: null } },
			null,
		],
	])("can be managed or not: %s", (_place, path, state, id) => {
		openHostedFront(path);
		resetAccountForTests(state);
		const { result } = renderHook(() => useOwnVault());
		expect(result.current?.id ?? null).toBe(id);
	});
});
