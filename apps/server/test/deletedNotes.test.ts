import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
	DeletedNote,
	DeletedNotesResponse,
	VaultResponse,
} from "../../../packages/protocol/src/index.ts";
import { accessTicketKey, signAccessTicket } from "../src/accessTickets.ts";
import { ChangeEmitter } from "../src/changeEmitter.ts";
import { git } from "../src/git.ts";
import { closeVaultServer, createVaultServer } from "../src/server.ts";
import { LocalDiskStore } from "../src/store.ts";
import type { Vault } from "../src/vault.ts";
import {
	bearer,
	NOTE,
	NOTE_VIEWER,
	OTHER_NOTE,
	TOKEN,
	VAULT_VIEWER,
} from "./accessHelpers.ts";
import { createFixture, type Fixture, SEED_NOTES } from "./helpers.ts";

// TOL-642: what was deleted can be listed and brought back, without a list kept anywhere.

let fixture: Fixture;
let vault: Vault;
let server: Server;
let base: string;

beforeEach(async () => {
	fixture = await createFixture();
	vault = await fixture.openVault({ fetchIntervalMs: 0 });
	server = await createVaultServer({
		vault,
		store: new LocalDiskStore(join(fixture.root, "server", "state")),
		token: TOKEN,
		maxBodyBytes: 1024 * 1024,
		collab: false,
		changes: new ChangeEmitter(),
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
	await closeVaultServer(server);
	await vault.idle();
	await fixture.cleanup();
});

/** The only host these tests may call: the server they started on loopback. */
const LOOPBACK_HOSTS = new Set(["127.0.0.1"]);

interface Call extends RequestInit {
	path: string;
	credential?: string;
}

function call({ path, credential = TOKEN, ...init }: Call): Promise<Response> {
	const url = new URL(path, base);
	const headers = {
		...bearer(credential),
		...(init.headers as Record<string, string>),
	};
	if (LOOPBACK_HOSTS.has(url.hostname)) {
		return fetch(url, { ...init, headers });
	}
	throw new Error(`these tests only call their own server, not ${url.host}`);
}

const address = (path: string): string => `/v1/files/${encodeURI(path)}`;

async function create(note: { path: string; content: string }): Promise<void> {
	const response = await call({
		path: address(note.path),
		method: "PUT",
		body: note.content,
		headers: { "if-none-match": "*" },
	});
	expect(response.status).toBe(201);
	await response.arrayBuffer();
}

async function remove({ path, credential }: Call): Promise<void> {
	const current = await call({ path: address(path) });
	await current.arrayBuffer();
	const response = await call({
		path: address(path),
		credential,
		method: "DELETE",
		headers: { "if-match": current.headers.get("etag") ?? "" },
	});
	expect(response.status).toBe(200);
	await response.arrayBuffer();
}

function post({
	path,
	body,
}: {
	path: string;
	body: unknown;
}): Promise<Response> {
	return call({
		path,
		method: "POST",
		body: JSON.stringify(body),
		headers: { "content-type": "application/json" },
	});
}

interface Question {
	query?: string;
	credential?: string;
}

async function answer({
	query = "",
	credential,
}: Question = {}): Promise<DeletedNotesResponse> {
	const response = await call({ path: `/v1/deleted${query}`, credential });
	expect(response.status).toBe(200);
	return (await response.json()) as DeletedNotesResponse;
}

/** The whole list, in a vault where it fits into one part. */
async function deleted(question: Question = {}): Promise<DeletedNote[]> {
	const { notes, next } = await answer(question);
	expect(next).toBeNull();
	return notes;
}

const paths = (notes: DeletedNote[]): string[] => notes.map(({ path }) => path);

/** The paths of every part, up to the one after which nothing follows. */
async function parts(query: string): Promise<string[][]> {
	const listed: string[][] = [];
	let from = "";
	while (listed.length < 10) {
		const { notes, next } = await answer({ query: `?${query}${from}` });
		listed.push(paths(notes));
		if (next === null) return listed;
		from = `&cursor=${next}`;
	}
	throw new Error("the list does not end");
}

async function createAndRemove(...notes: string[]): Promise<void> {
	for (const path of notes) await create({ path, content: `# ${path}\n` });
	for (const path of notes) await remove({ path });
}

/** Commits that change nothing, made elsewhere and pushed to the vault's remote. */
async function pullEmptyCommits(count: number): Promise<void> {
	const seconds = Math.floor(Date.now() / 1000);
	const commit = `commit refs/heads/main\ncommitter Desktop <desktop@tolaria.invalid> ${seconds} +0000\ndata 0\n`;
	const start = "from refs/heads/main^0\n";
	const input = commit + start + commit.repeat(count - 1);
	// They follow on everything done so far.
	await vault.idle();
	await git(fixture.remote, ["fast-import", "--quiet"], { input });
	await vault.syncNow();
}

function editorTicket(name: string): string {
	const iat = Date.now();
	return signAccessTicket(
		{
			v: 1,
			sub: name.toLowerCase(),
			grants: [{ scope: "*", role: "editor" }],
			iat,
			exp: iat + 60_000,
			author: { name, email: `${name.toLowerCase()}@example.com` },
		},
		accessTicketKey(TOKEN),
	);
}

describe("the notes that were deleted", () => {
	it("is empty in a vault where nothing was deleted", async () => {
		expect(await deleted()).toEqual([]);
	});

	it("lists them newest first, with title, type, folder, time and who did it", async () => {
		await create({
			path: "workshops/pricing-session.md",
			content: "---\ntype: Event\n---\n# Pricing session\n\nNumbers.\n",
		});
		await remove({ path: NOTE });
		await remove({
			path: "workshops/pricing-session.md",
			credential: editorTicket("Ana"),
		});

		const notes = await deleted();

		expect(
			notes.map(({ path, title, type, deletedBy }) => ({
				path,
				title,
				type,
				deletedBy,
			})),
		).toEqual([
			{
				path: "workshops/pricing-session.md",
				title: "Pricing session",
				type: "Event",
				deletedBy: "Ana",
			},
			{
				path: NOTE,
				title: "Alpha",
				type: "Note",
				deletedBy: "Tolaria Remote",
			},
		]);
		expect(Date.now() - Date.parse(notes[0].deletedAt)).toBeLessThan(60_000);
	});

	it("names the version that brings a note back with its folder and content", async () => {
		await remove({ path: NOTE });
		const [{ path, checkpoint }] = await deleted();

		const response = await post({
			path: "/v1/restore",
			body: { path, checkpoint },
		});

		expect(response.status).toBe(201);
		const content = await call({ credential: TOKEN, path: address(NOTE) });
		expect(await content.text()).toBe(SEED_NOTES[NOTE]);
		expect(await deleted()).toEqual([]);
	});

	it("shows a note that was deleted twice once, with its last version", async () => {
		await remove({ path: NOTE });
		await create({ path: NOTE, content: "# Alpha again\n" });
		await remove({ path: NOTE });

		const notes = await deleted();

		expect(notes.map(({ title }) => title)).toEqual(["Alpha again"]);
	});

	it("leaves out moved notes, attachments and hidden folders", async () => {
		await create({ path: ".archive/old.md", content: "# Old\n" });
		await post({
			path: "/v1/rename",
			body: { from: NOTE, to: "archive/alpha.md" },
		});
		await remove({ path: "attachments/pixel.bin" });
		await remove({ path: ".archive/old.md" });

		expect(await deleted()).toEqual([]);
	});

	it("lists every note of a deleted folder, whatever its name", async () => {
		await create({ path: 'talks/:(glob)* "one".md', content: "Only text.\n" });
		await create({
			path: "talks/twoé.md",
			content: "---\ntitle: The second\n---\n",
		});
		const folder = await post({
			path: "/v1/folders/delete",
			body: { path: "talks" },
		});
		expect(folder.status).toBe(200);

		const titles = (await deleted()).map(({ path, title }) => [path, title]);

		expect(titles).toContainEqual(["talks/twoé.md", "The second"]);
		expect(titles).toContainEqual([
			'talks/:(glob)* "one".md',
			':(Glob)* "One"',
		]);
	});

	it("leaves out what was deleted before the time asked for", async () => {
		await remove({ path: NOTE });
		const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
		const yesterday = new Date(Date.now() - 86_400_000).toISOString();

		expect(await deleted({ query: `?since=${tomorrow}` })).toEqual([]);
		expect(await deleted({ query: `?since=${yesterday}` })).toHaveLength(1);
	});

	it("refuses a time that is none", async () => {
		const response = await call({
			credential: TOKEN,
			path: "/v1/deleted?since=--all",
		});

		expect(response.status).toBe(400);
		await response.arrayBuffer();
	});
});

describe("a list that is longer than one part", () => {
	it("is handed out newest first, with the place where each part goes on", async () => {
		await createAndRemove("a.md", "b.md", "c.md", "d.md", "e.md");
		const yesterday = new Date(Date.now() - 86_400_000).toISOString();

		expect(await parts(`limit=2&since=${yesterday}`)).toEqual([
			["e.md", "d.md"],
			["c.md", "b.md"],
			["a.md"],
		]);
	});

	it("says that nothing follows when the last part is full", async () => {
		await createAndRemove("a.md", "b.md");

		expect(await parts("limit=2")).toEqual([["b.md", "a.md"]]);
	});

	it("goes on behind deletions the list leaves out", async () => {
		await createAndRemove("a.md", "one.bin", "two.bin", "three.bin");

		const listed = await parts("limit=1");

		expect(listed.length).toBeGreaterThan(1);
		expect(listed.flat()).toEqual(["a.md"]);
	});

	it("goes on inside a folder that was deleted at once", async () => {
		await create({ path: "talks/one.md", content: "# One\n" });
		await create({ path: "talks/slides.bin", content: "Slides" });
		await create({ path: "talks/three.md", content: "# Three\n" });
		await create({ path: "talks/two.md", content: "# Two\n" });
		await post({ path: "/v1/folders/delete", body: { path: "talks" } });

		expect(await parts("limit=1")).toEqual([
			["talks/one.md"],
			["talks/three.md"],
			["talks/two.md"],
		]);
	});

	it("goes on at the same place when the list changes in between", async () => {
		await createAndRemove("a.md", "b.md", "c.md");
		const { notes, next } = await answer({ query: "?limit=1" });
		expect(paths(notes)).toEqual(["c.md"]);

		const [{ path, checkpoint }] = notes;
		await post({ path: "/v1/restore", body: { path, checkpoint } });
		await remove({ path: NOTE });

		const rest = await answer({ query: `?limit=2&cursor=${next}` });
		expect(paths(rest.notes)).toEqual(["b.md", "a.md"]);
		expect(rest.next).toBeNull();
	});

	it("looks through a long history over several parts", async () => {
		await remove({ path: NOTE });
		await pullEmptyCommits(2_500);

		expect(await parts("limit=100")).toEqual([[], [NOTE]]);
	});

	it.each([
		["a limit that is no number", "?limit=all"],
		["a limit of nothing", "?limit=0"],
		["a cursor that is none", "?cursor=HEAD"],
		["a cursor of another history", `?cursor=${"a".repeat(40)}.0`],
	])("refuses %s", async (_name, query) => {
		const response = await call({ path: `/v1/deleted${query}` });

		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({
			error: { code: "invalid_request" },
		});
	});
});

describe("who sees the deleted notes", () => {
	it("shows them to someone who can view the whole vault", async () => {
		await remove({ path: OTHER_NOTE });

		expect(await deleted({ credential: VAULT_VIEWER() })).toHaveLength(1);
	});

	it("refuses someone who only holds single notes", async () => {
		await remove({ path: OTHER_NOTE });

		const response = await call({
			credential: NOTE_VIEWER(),
			path: "/v1/deleted",
		});

		expect(response.status).toBe(403);
		expect(await response.text()).not.toContain(OTHER_NOTE);
	});

	it("is announced in the vault's description", async () => {
		const response = await call({ credential: TOKEN, path: "/v1/vault" });
		const { capabilities } = (await response.json()) as VaultResponse;

		expect(capabilities).toContain("history.deleted");
	});
});
