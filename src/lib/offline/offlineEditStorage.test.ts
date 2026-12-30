import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
	setAccountCookie,
} from "../account/account.testUtils";
import { resetPagePersonForTests } from "../account/pagePerson";
import { applySharedVaultBase } from "../vaultBackend/remoteConfig";
import { stubIndexedDb } from "./fakeIndexedDb.testUtils";
import { deleteOutboxOfOwnVault } from "./offlineEditDatabase";
import {
	indexedDbOfflineEditStorage,
	type OfflineEditStorage,
} from "./offlineEditStorage";

let outbox: Map<string, unknown>;

/** The outbox as a page has it that somebody loads at `path`. */
function openAs(cookie: string | null, path = "/"): OfflineEditStorage {
	openHostedFront(path);
	applySharedVaultBase();
	setAccountCookie(cookie);
	resetPagePersonForTests();
	return indexedDbOfflineEditStorage();
}

async function keep(storage: OfflineEditStorage, path: string): Promise<void> {
	const edit = { path, content: "", baseRevision: null, live: false };
	await storage.update(path, () => edit);
}

async function pathsIn(storage: OfflineEditStorage): Promise<string[]> {
	return (await storage.load()).map(({ path }) => path);
}

beforeEach(async () => {
	outbox = stubIndexedDb()("tolaria-offline-edits");
	await keep(openAs("u_nora"), "a.md");
	await keep(openAs("u_nora", "/vaults/v_1/"), "b.md");
});

afterEach(() => {
	leaveHostedFront();
	resetPagePersonForTests();
});

describe("the offline outbox of a browser several people use (TOL-646)", () => {
	it("gives each vault the changes made in it", async () => {
		expect(await pathsIn(openAs("u_nora"))).toEqual(["a.md"]);
		expect(await pathsIn(openAs("u_nora", "/vaults/v_1/"))).toEqual(["b.md"]);
	});

	it("shows and gives up only one's own changes", async () => {
		const omars = openAs("u_omar");
		expect(await pathsIn(omars)).toEqual([]);
		expect(await omars.count()).toBe(0);
		await keep(omars, "c.md");
		await omars.clear();
		expect(outbox.size).toBe(2);
	});

	it("counts and gives up one's changes in every vault", async () => {
		const noras = openAs("u_nora");
		expect(await noras.count()).toBe(2);
		await noras.clear();
		expect(outbox.size).toBe(0);
	});

	it("gives up the changes to one's own vault alone, once that is gone (TOL-676)", async () => {
		const omars = openAs("u_omar");
		await keep(omars, "c.md");
		await deleteOutboxOfOwnVault("u_nora");
		expect(await pathsIn(omars)).toEqual(["c.md"]);
		expect(await pathsIn(openAs("u_nora"))).toEqual([]);
		expect(await pathsIn(openAs("u_nora", "/vaults/v_1/"))).toEqual(["b.md"]);
	});

	it("keeps what a visitor of a public link typed apart from every account", async () => {
		const visitors = openAs("u_nora", "/links/abc/");
		expect(await pathsIn(visitors)).toEqual([]);
		await keep(visitors, "d.md");
		await openAs("u_nora").clear();
		expect(await pathsIn(openAs("none", "/links/abc/"))).toEqual(["d.md"]);
	});
});
