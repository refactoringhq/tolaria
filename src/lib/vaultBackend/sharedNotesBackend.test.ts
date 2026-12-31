import { afterEach, describe, expect, it, vi } from "vitest";
import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import {
	leaveHostedFront,
	openHostedFront,
} from "../account/account.testUtils";
import {
	resetSharedNotesLoadForTests,
	sharedNotesFailed,
} from "../sharing/sharedNotesLoad";
import {
	getVaultAccess,
	resetVaultAccessForTests,
	subscribeVaultAccess,
	type VaultAccessState,
} from "../sharing/vaultAccess";
import { createCommandVaultBackend } from "./commandVaultBackend";
import { withSharedNotes } from "./sharedNotesBackend";
import type { VaultBackend, VaultFile } from "./types";

const NOTES = new Map([
	[
		"trips/lisbon.md",
		"---\ntype: Trip\n---\n# Lisbon in May\n\nBook the train to Sintra.",
	],
	["budget.md", "# Budget\n\nThe train is 12 euros."],
	["secret.md", "# Secret"],
]);

function given(...scopes: string[]): VaultAccessState {
	const grants = scopes.map((scope) => ({ scope, role: "viewer" as const }));
	return { kind: "shared", access: { subject: "u_ben", grants } };
}

/** A vault server that answers only for single notes, and one that lists everything. */
function serverBackend() {
	const read = vi.fn((path: string): Promise<VaultFile> => {
		const content = NOTES.get(path);
		return content === undefined
			? Promise.reject(new RemoteError(404, `404 for ${path}`))
			: Promise.resolve({ path, content, revision: `"${path}"` });
	});
	const list = vi.fn().mockResolvedValue([]);
	const reload = vi.fn().mockResolvedValue([]);
	const reloadEntry = vi.fn().mockResolvedValue({ path: "from-server.md" });
	const search = vi.fn().mockResolvedValue({ results: [], elapsedMs: 3 });
	const listFolders = vi.fn().mockResolvedValue([{ name: "trips" }]);
	const listViews = vi.fn().mockResolvedValue([{ filename: "all.yml" }]);
	const base = createCommandVaultBackend({ dialect: "mock", invoke: vi.fn() });
	const backend: VaultBackend = {
		...base,
		files: { ...base.files, read, list, reload, reloadEntry, search },
		chrome: { listFolders, listViews },
	};
	const refused = [list, reload, reloadEntry, search, listFolders, listViews];
	return { backend: withSharedNotes(backend), read, list, search, refused };
}

afterEach(() => {
	leaveHostedFront();
	resetVaultAccessForTests();
	resetSharedNotesLoadForTests();
});

describe("someone who was given single notes", () => {
	it("gets a list of these notes, read as the server would index them", async () => {
		resetVaultAccessForTests(
			given("trips/lisbon.md", "budget.md", "budget.md"),
		);
		const { backend, read } = serverBackend();

		const entries = await backend.files.list();

		expect(
			entries.map(({ path, title, isA }) => ({ path, title, isA })),
		).toEqual([
			{ path: "budget.md", title: "Budget", isA: "Note" },
			{ path: "trips/lisbon.md", title: "Lisbon in May", isA: "Trip" },
		]);
		expect(entries.at(1)?.snippet).toContain("Book the train");
		expect(read).toHaveBeenCalledTimes(2);
	});

	it("never asks the server for a list, a search, folders or views", async () => {
		resetVaultAccessForTests(given("budget.md"));
		const { backend, refused } = serverBackend();

		await backend.files.list();
		await backend.files.reload();
		expect((await backend.files.reloadEntry("budget.md")).title).toBe("Budget");
		await backend.files.search("train");
		expect(await backend.chrome.listFolders()).toEqual([]);
		expect(await backend.chrome.listViews()).toEqual([]);

		for (const question of refused) expect(question).not.toHaveBeenCalled();
	});

	it.each([
		[404, "deleted or moved"],
		[403, "taken back meanwhile"],
	])("leaves out a note that was %s (%s)", async (status) => {
		resetVaultAccessForTests(given("gone.md", "budget.md"));
		const { backend, read } = serverBackend();
		read.mockRejectedValueOnce(new RemoteError(status, "gone"));
		const entries = await backend.files.list();

		expect(entries.map((entry) => entry.path)).toEqual(["budget.md"]);
		expect(sharedNotesFailed()).toBe(false);
	});

	it("has nothing to show when the only note is gone, which is no failure", async () => {
		resetVaultAccessForTests(given("gone.md"));

		expect(await serverBackend().backend.files.list()).toEqual([]);
		expect(sharedNotesFailed()).toBe(false);
	});

	it("says why when none of the notes can be read", async () => {
		resetVaultAccessForTests(given("budget.md"));
		const { backend, read } = serverBackend();
		read.mockRejectedValueOnce(new TypeError("Failed to fetch"));

		await expect(backend.files.list()).rejects.toThrow("Failed to fetch");
		expect(sharedNotesFailed()).toBe(true);
	});

	it("knows that a note is missing for a failure, until all could be read", async () => {
		resetVaultAccessForTests(given("trips/lisbon.md", "budget.md"));
		const { backend, read } = serverBackend();
		read.mockRejectedValueOnce(new RemoteError(503, "starting"));

		expect(await backend.files.list()).toHaveLength(1);
		expect(sharedNotesFailed()).toBe(true);
		expect(await backend.files.reload()).toHaveLength(2);
		expect(sharedNotesFailed()).toBe(false);
	});

	it("searches the titles and the text of these notes, titles first", async () => {
		resetVaultAccessForTests(given("trips/lisbon.md", "budget.md"));
		const { files } = serverBackend().backend;

		const found = async (query: string, limit?: number) =>
			(await files.search(query, { limit })).results.map(
				(result) => result.path,
			);
		expect(await found(" Train ")).toEqual(["trips/lisbon.md", "budget.md"]);
		expect(await found("budget")).toEqual(["budget.md"]);
		expect(await found("train", 1)).toHaveLength(1);
		expect(await found("secret")).toEqual([]);
		expect(await found("  ")).toEqual([]);
		expect((await files.search("sintra")).results).toEqual([
			{
				title: "Lisbon in May",
				path: "trips/lisbon.md",
				snippet: "Book the train to Sintra.",
				score: 1,
				noteType: null,
			},
		]);
	});

	it.each([403, 404])(
		"asks again what is shared when a note is refused with %s",
		async (status) => {
			openHostedFront("/vaults/v_1/?note=budget.md");
			resetVaultAccessForTests(given("budget.md", "trips/lisbon.md"));
			const left = given("trips/lisbon.md");
			const fetch = vi.fn(async () =>
				Response.json({ access: left.kind === "shared" && left.access }),
			);
			vi.stubGlobal("fetch", fetch);
			const { backend, read } = serverBackend();
			read.mockRejectedValue(new RemoteError(status, "refused"));

			await expect(backend.files.read("budget.md")).rejects.toThrow("refused");
			await vi.waitFor(() => expect(getVaultAccess()).toEqual(left));

			expect(fetch).toHaveBeenCalledTimes(1);
			expect(sharedNotesFailed()).toBe(false);
		},
	);

	it("says that a note is refused only when it knows what is shared now", async () => {
		openHostedFront("/vaults/v_1/?note=budget.md");
		resetVaultAccessForTests(given("budget.md", "trips/lisbon.md"));
		const access = Promise.withResolvers<Response>();
		vi.stubGlobal("fetch", () => access.promise);
		const { backend, read } = serverBackend();
		read.mockRejectedValue(new RemoteError(404, "refused"));
		const order: string[] = [];
		const stop = subscribeVaultAccess(() => order.push("access"));

		const refused = backend.files.read("budget.md").catch(() => {
			order.push("refused");
		});
		await vi.waitFor(() => expect(read).toHaveBeenCalled());
		const grants = [{ scope: "costs.md", role: "viewer" }];
		access.resolve(Response.json({ access: { subject: "u_ben", grants } }));
		await refused;
		stop();

		expect(order).toEqual(["access", "refused"]);
	});

	it("asks once what is shared now when the list lacks notes", async () => {
		openHostedFront("/vaults/v_1/");
		resetVaultAccessForTests(given("gone.md", "moved.md", "budget.md"));
		const grants = [{ scope: "budget.md", role: "viewer" }];
		const fetch = vi.fn(async () =>
			Response.json({ access: { subject: "u_ben", grants } }),
		);
		vi.stubGlobal("fetch", fetch);

		const entries = await serverBackend().backend.files.list();

		expect(entries.map((entry) => entry.path)).toEqual(["budget.md"]);
		await vi.waitFor(() =>
			expect(getVaultAccess()).toEqual(given("budget.md")),
		);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it("doesn't ask what is shared when all notes of the list are there", async () => {
		openHostedFront("/vaults/v_1/");
		resetVaultAccessForTests(given("trips/lisbon.md", "budget.md"));
		const fetch = vi.fn();
		vi.stubGlobal("fetch", fetch);

		await serverBackend().backend.files.list();

		expect(fetch).not.toHaveBeenCalled();
	});

	it("knows that a note it opens is missing for a failure", async () => {
		resetVaultAccessForTests(given("budget.md"));
		const { backend, read } = serverBackend();
		read.mockRejectedValueOnce(new TypeError("Failed to fetch"));

		await expect(backend.files.read("budget.md")).rejects.toThrow();

		expect(sharedNotesFailed()).toBe(true);
	});

	it("sees nothing any more when the share was taken back", async () => {
		resetVaultAccessForTests({ kind: "revoked" });

		expect(await serverBackend().backend.files.list()).toEqual([]);
	});
});

it("waits with the list until the server has said what may be opened", async () => {
	openHostedFront("/vaults/v_1/?note=budget.md");
	const access = Promise.withResolvers<Response>();
	vi.stubGlobal("fetch", () => access.promise);
	const { backend, list, read } = serverBackend();

	const entries = backend.files.list();
	await vi.dynamicImportSettled();
	expect(getVaultAccess().kind).toBe("checking");
	expect(read).not.toHaveBeenCalled();
	const grants = [{ scope: "budget.md", role: "viewer" }];
	access.resolve(Response.json({ access: { subject: "u_ben", grants } }));

	expect((await entries).map((entry) => entry.path)).toEqual(["budget.md"]);
	expect(list).not.toHaveBeenCalled();
});

it.each<[string, VaultAccessState]>([
	["the owner", { kind: "owner" }],
	["someone the whole vault is shared with", given("*", "budget.md")],
])("asks the server for everything for %s", async (_who, access) => {
	resetVaultAccessForTests(access);
	const { backend, read, refused } = serverBackend();

	await backend.files.list();
	await backend.files.reload();
	await backend.files.reloadEntry("budget.md");
	await backend.files.search("train", { limit: 5 });
	expect(await backend.chrome.listFolders()).toEqual([{ name: "trips" }]);
	expect(await backend.chrome.listViews()).toEqual([{ filename: "all.yml" }]);

	for (const question of refused) expect(question).toHaveBeenCalledTimes(1);
	expect(read).not.toHaveBeenCalled();
});
