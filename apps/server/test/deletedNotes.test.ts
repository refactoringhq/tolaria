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

async function deleted({
	query = "",
	credential,
}: Question = {}): Promise<DeletedNote[]> {
	const response = await call({ path: `/v1/deleted${query}`, credential });
	expect(response.status).toBe(200);
	return ((await response.json()) as DeletedNotesResponse).notes;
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
