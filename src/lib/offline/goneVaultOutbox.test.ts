import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	setAccountCookie,
	stubFront,
} from "../account/account.testUtils";
import { resetAccountForTests } from "../account/accountStore";
import { createVaultBackend } from "../vaultBackend";
import { stubIndexedDb } from "./fakeIndexedDb.testUtils";
import { indexedDbOfflineEditStorage } from "./offlineEditStorage";
import { keepOfflineEdit, resetOfflineEditsForTests } from "./offlineEdits";
import { startWebOfflineEditSync } from "./offlineNoteWrites";

const NOTE = "https://front.test/v1/files/a.md";
const NEW_VAULT = { ...NORA, vault: { ...NORA.vault, id: "v_new" } };

let outbox: Map<string, unknown>;
let stop: (() => void) | undefined;

/** The front says whose vault is whose. Answers what this page asked it for, in order. */
function front(account: object): () => string[] {
	const fetch = stubFront({
		"/api/account": () => Response.json(account),
		[NOTE]: () => new Response("{}", { headers: { etag: '"rev-2"' } }),
	});
	return () =>
		fetch.mock.calls.map(([address, init]) =>
			`${init?.method ?? "GET"} ${address}`.replace("https://front.test", ""),
		);
}

const sync = () => {
	stop = startWebOfflineEditSync(window);
};
const openTheNote = () => {
	void createVaultBackend()
		.files.read("a.md")
		.catch(() => undefined);
};
const WAYS = [
	["when the page opens", sync],
	["when its note is opened", openTheNote],
] as const;

beforeEach(async () => {
	outbox = stubIndexedDb()("tolaria-offline-edits");
	openHostedFront();
	setAccountCookie("u_nora");
	resetAccountForTests({ status: "ready", account: NORA });
	resetOfflineEditsForTests(indexedDbOfflineEditStorage());
	await keepOfflineEdit({ path: "a.md", content: "", baseRevision: null });
});

afterEach(() => {
	stop?.();
	stop = undefined;
	leaveHostedFront();
	resetAccountForTests();
});

describe("what was typed into a vault that may be gone (TOL-676)", () => {
	it.each(WAYS)("never gets into the new one %s", async (_, send) => {
		const assign = vi.fn();
		vi.stubGlobal("location", { ...window.location, pathname: "/", assign });
		const asked = front(NEW_VAULT);
		send();
		await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(asked()).toEqual(["GET /api/account"]);
		expect(outbox.size).toBe(0);
	});

	it.each(WAYS)(
		"is sent %s, once it is sure that it is still there",
		async (_, send) => {
			const asked = front(NORA);
			send();
			await vi.waitFor(() => expect(outbox.size).toBe(0));
			expect(asked().slice(0, 2)).toEqual([
				"GET /api/account",
				"PUT /v1/files/a.md",
			]);
		},
	);
});
