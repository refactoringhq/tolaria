import { mkdir, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import type {
	AccessTicketAuthor,
	DatedGrant,
} from "../../../packages/protocol/src/index.ts";
import { accessTicketKey, signAccessTicket } from "../src/accessTickets.ts";
import { ChangeEmitter } from "../src/changeEmitter.ts";
import {
	type CollabOptions,
	closeVaultServer,
	createVaultServer,
} from "../src/server.ts";
import { LocalDiskStore } from "../src/store.ts";
import type { Vault, VaultOptions } from "../src/vault.ts";
import { bearer, TOKEN } from "./accessHelpers.ts";
import { createFixture, type Fixture } from "./helpers.ts";

/** Texts long enough to tell the notes apart, as real ones do. */
export const TRIP = `# Trip to Norway

We take the night train from Oslo to Bergen on the fourth of June.
Anna books the cabin by the fjord, and Paul brings the boat.
On the last evening everybody cooks one dish from home.
The way back goes over the mountains, with a stop at the glacier.
`;
export const SALARIES = `# Salaries

Everything in this table is confidential and stays with the two founders.
Maria moves to the senior level in March, with a raise of eight percent.
Two open positions wait for the budget of the second quarter.
`;

/** The only host these tests may call: the server they started on loopback. */
const LOOPBACK_HOSTS = new Set(["127.0.0.1"]);

export interface Call extends RequestInit {
	path: string;
	credential?: string;
}

interface TicketParts {
	subject?: string;
	grants: DatedGrant[];
	at?: string;
	iat?: number;
	author?: AccessTicketAuthor;
}

/** A ticket for somebody else than the owner, signed as the front end signs it. */
export function datedTicket({
	subject = "guest-1",
	grants,
	at,
	iat = Date.now(),
	author,
}: TicketParts): string {
	const payload = { v: 1 as const, sub: subject, grants, at, iat, author };
	return signAccessTicket(
		{ ...payload, exp: iat + 60_000 },
		accessTicketKey(TOKEN),
	);
}

type Files = Record<string, string | Uint8Array | null>;

/** A vault server on loopback, with the calls the tests of shared notes make. */
export class ServedVault {
	readonly fixture: Fixture;
	readonly vault: Vault;
	readonly origin: string;
	readonly changes: ChangeEmitter;
	private readonly server: Server;

	private constructor(parts: {
		fixture: Fixture;
		vault: Vault;
		server: Server;
		changes: ChangeEmitter;
	}) {
		this.fixture = parts.fixture;
		this.vault = parts.vault;
		this.server = parts.server;
		this.changes = parts.changes;
		this.origin = `http://127.0.0.1:${(parts.server.address() as AddressInfo).port}`;
	}

	static async start(
		collab: CollabOptions | false = false,
		options: Partial<VaultOptions> = {},
	): Promise<ServedVault> {
		const fixture = await createFixture();
		const changes = new ChangeEmitter();
		const vault = await fixture.openVault({
			fetchIntervalMs: 0,
			onVaultEvent: (event) => changes.emit(event),
			...options,
		});
		const server = await createVaultServer({
			vault,
			store: new LocalDiskStore(join(fixture.root, "server", "state")),
			token: TOKEN,
			maxBodyBytes: 1024 * 1024,
			collab,
			changes,
		});
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
		return new ServedVault({ fixture, vault, server, changes });
	}

	async stop(): Promise<void> {
		await closeVaultServer(this.server);
		await this.vault.idle();
		await this.fixture.cleanup();
	}

	call({ path, credential = TOKEN, ...init }: Call): Promise<Response> {
		const url = new URL(path, this.origin);
		const headers = {
			...bearer(credential),
			...(init.headers as Record<string, string>),
		};
		if (LOOPBACK_HOSTS.has(url.hostname)) {
			return fetch(url, { ...init, headers });
		}
		throw new Error(`these tests only call their own server, not ${url.host}`);
	}

	/** The JSON a request is answered with; fails when it is refused. */
	async json<T>(call: Call): Promise<T> {
		const response = await this.call(call);
		if (response.ok) return (await response.json()) as T;
		throw new Error(`${call.path}: ${response.status}`);
	}

	post<T>({
		path,
		body,
		credential,
	}: {
		path: string;
		body: unknown;
		credential?: string;
	}): Promise<T> {
		const init = { method: "POST", body: JSON.stringify(body) };
		return this.json<T>({ path, credential, ...init });
	}

	head(): Promise<string> {
		return this.vault.head();
	}

	/** The status a note is answered with, and its text when it is there. */
	async read(call: Call): Promise<{ status: number; text: string }> {
		const path = `/v1/files/${encodeURI(call.path)}`;
		const response = await this.call({ ...call, path });
		const text = await response.text();
		return { status: response.status, text: response.ok ? text : "" };
	}

	/** Writes a note over whatever is there, and answers the status. */
	async write(call: Call & { content: string }): Promise<number> {
		const { content, ...rest } = call;
		const response = await this.call({
			...rest,
			path: `/v1/files/${encodeURI(call.path)}`,
			method: "PUT",
			body: content,
			headers: { "if-match": "*" },
		});
		await response.arrayBuffer();
		return response.status;
	}

	async remove(path: string): Promise<{ checkpoint?: string }> {
		const address = `/v1/files/${encodeURI(path)}`;
		const { headers } = await this.call({ path: address });
		const init = { headers: { "if-match": headers.get("etag") ?? "" } };
		return this.json({ path: address, method: "DELETE", ...init });
	}

	rename(from: string, to: string): Promise<unknown> {
		return this.post({ path: "/v1/rename", body: { from, to } });
	}

	/** One commit made with git, as it reaches the vault's remote. */
	async commitElsewhere(files: Files): Promise<void> {
		const { desktop } = this.fixture;
		await desktop.run(["pull", "-q", "--no-rebase", "--no-edit"]);
		for (const [path, content] of Object.entries(files)) {
			const file = join(desktop.dir, path);
			await mkdir(dirname(file), { recursive: true });
			await (content === null ? rm(file) : writeFile(file, content));
		}
		await desktop.run(["add", "-A"]);
		await desktop.run(["commit", "-q", "-m", "desktop: several files"]);
		await desktop.run(["push", "-q", "hub", "HEAD:refs/heads/main"]);
	}

	/** The same, and the vault has pulled it. */
	async commitWithGit(files: Files): Promise<void> {
		await this.commitElsewhere(files);
		await this.vault.syncNow();
	}
}
