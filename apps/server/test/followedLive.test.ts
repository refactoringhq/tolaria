import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import {
	type AccessRevocationResult,
	type AccessRole,
	type ChangeEvent,
	COLLAB_CLOSE,
	type CollabAccess,
	type DatedGrant,
	ROUTES,
	type SearchResponse,
} from "../../../packages/protocol/src/index.ts";
import { bearer } from "./accessHelpers.ts";
import { settle } from "./collabHelpers.ts";
import { commandsWhileHeld } from "./heldVault.ts";
import { type OpenNote, OpenNotes, upgradeStatus } from "./openNotes.ts";
import { datedTicket, SALARIES, ServedVault, TRIP } from "./servedVault.ts";

// TOL-658: what a guest has open follows the shared note, and never turns into another note.

const NOTE = "plans/trip.md";
const MOVED = "travel/norway.md";
const OTHER = "private/salaries.md";

let served: ServedVault;
let notes: OpenNotes;

beforeEach(async () => {
	served = await ServedVault.start({
		policy: { idleMs: 30, maxWaitMs: 5_000 },
		lingerMs: 10,
	});
	notes = new OpenNotes(served);
	await served.write({ path: NOTE, content: TRIP });
	await served.write({ path: OTHER, content: SALARIES });
});

afterEach(async () => {
	notes.close();
	await settle(20);
	await served.stop();
});

async function guest(role: AccessRole = "editor"): Promise<string> {
	return datedTicket({
		grants: [{ scope: NOTE, role }],
		at: await served.head(),
	});
}

async function openAs(
	credential: string,
	access: CollabAccess = "write",
): Promise<OpenNote> {
	const note = await notes.open({ path: NOTE, credential, access });
	await note.provider.whenSynced();
	return note;
}

const textOf = async (path: string): Promise<string> =>
	(await served.read({ path })).text;

/** Whether a socket is still open after everything on the way has arrived. */
async function staysOpen({ socket }: OpenNote): Promise<boolean> {
	await settle(20);
	return socket.readyState === WebSocket.OPEN;
}

describe("a guest who has the note open", () => {
	it("goes on editing it when it is renamed", async () => {
		const open = await openAs(await guest());

		await served.rename(NOTE, MOVED);
		open.type("Our ");

		await expect.poll(() => textOf(MOVED)).toContain("Our Trip to Norway");
		expect(await staysOpen(open)).toBe(true);
	});

	it("goes on editing it when git shows that it was renamed", async () => {
		const open = await openAs(await guest());

		await served.commitWithGit({ [NOTE]: null, [MOVED]: TRIP });
		open.type("Our ");

		await expect.poll(() => textOf(MOVED)).toContain("Our Trip to Norway");
	});

	it("is out, and has read nothing, when another note takes its place", async () => {
		const open = await openAs(await guest());

		await served.commitWithGit({ [NOTE]: SALARIES });

		expect(await open.closed).toBe(COLLAB_CLOSE.revoked);
		expect(open.text()).toContain("Trip to Norway");
		expect(open.text()).not.toContain("confidential");
	});

	it("is out when two notes swap their names, and nobody reads the other one", async () => {
		const trip = await openAs(await guest());
		const salaries = await notes.open({
			path: OTHER,
			credential: datedTicket({
				subject: "guest-2",
				grants: [{ scope: OTHER, role: "editor" }],
				at: await served.head(),
			}),
		});
		await salaries.provider.whenSynced();

		await served.commitWithGit({ [NOTE]: SALARIES, [OTHER]: TRIP });

		expect(await trip.closed).toBe(COLLAB_CLOSE.revoked);
		expect(await salaries.closed).toBe(COLLAB_CLOSE.revoked);
		expect(trip.text()).not.toContain("confidential");
		expect(salaries.text()).not.toContain("Norway");
	});

	it("cannot send anything into the note that took its place", async () => {
		const open = await openAs(await guest());
		// A client that goes on sending because it has not heard that it is out.
		open.socket.pause();

		await served.commitWithGit({ [NOTE]: SALARIES });
		open.type("Hacked ");
		await settle(30);

		const owner = await notes.open({ path: NOTE });
		await owner.provider.whenSynced();
		expect(owner.text()).toContain("# Salaries");
		expect(await textOf(NOTE)).toBe(SALARIES);
	});

	it("is told that the note is gone when it is deleted", async () => {
		const open = await openAs(await guest());

		await served.remove(NOTE);

		expect(await open.closed).toBe(COLLAB_CLOSE.gone);
	});
});

describe("opening a note while names change", () => {
	it("works with a ticket from before the rename", async () => {
		const address = await notes.addressFor({
			path: NOTE,
			credential: await guest(),
		});

		await served.rename(NOTE, MOVED);

		expect(await upgradeStatus(new WebSocket(address))).toBe(101);
	});

	it("is refused with a ticket whose note has made room for another one", async () => {
		const address = await notes.addressFor({
			path: NOTE,
			credential: await guest(),
		});
		await served.commitWithGit({ [NOTE]: SALARIES, [MOVED]: TRIP });

		const socket = new WebSocket(address);
		const received: unknown[] = [];
		socket.on("message", (data) => received.push(data));
		const code = await new Promise((resolve) => socket.on("close", resolve));

		expect(code).toBe(COLLAB_CLOSE.revoked);
		expect(received).toEqual([]);
	});

	it("never shows the other note when the change comes in between", async () => {
		const credential = await guest();
		const addresses = await Promise.all(
			[1, 2, 3].map(() => notes.addressFor({ path: NOTE, credential })),
		);

		const change = served.commitWithGit({ [NOTE]: SALARIES });
		const received: Buffer[] = [];
		const ends = addresses.map(async (address, index) => {
			await settle(index * 10);
			const socket = new WebSocket(address);
			socket.on("message", (data) => received.push(data as Buffer));
			return new Promise((resolve) => socket.on("close", resolve));
		});
		await change;

		expect(await Promise.all(ends)).toEqual(
			addresses.map(() => COLLAB_CLOSE.revoked),
		);
		expect(Buffer.concat(received).includes("confidential")).toBe(false);
	});

	it("goes by the note when the credential comes with the upgrade", async () => {
		const credential = await guest();
		const docId = await notes.docIdOf(NOTE);
		const otherId = await notes.docIdOf(OTHER);
		await served.rename(NOTE, MOVED);

		const open = await notes.openWithHeader({ docId, credential });
		await open.provider.whenSynced();

		expect(open.text()).toContain("Trip to Norway");
		const other = notes.websocketUrl(`${ROUTES.collabDocs}/${otherId}`);
		expect(
			await upgradeStatus(
				new WebSocket(other, { headers: bearer(credential) }),
			),
		).toBe(404);
	});

	it("keeps nobody waiting while the note is followed to today", async () => {
		const credential = await guest();
		const docId = await notes.docIdOf(NOTE);
		await served.commitWithGit({ [NOTE]: `${TRIP}\nBring boots.\n` });
		const commands = commandsWhileHeld(served.vault);

		const open = await notes.openWithHeader({ docId, credential });
		await open.provider.whenSynced();

		expect(open.text()).toContain("Bring boots.");
		expect(commands).toEqual([]);
	});

	it("keeps a viewer from writing when the credential comes with the upgrade", async () => {
		const docId = await notes.docIdOf(NOTE);
		const credential = await guest("viewer");
		await served.rename(NOTE, MOVED);
		const open = await notes.openWithHeader({ docId, credential });
		await open.provider.whenSynced();

		open.type("Our ");
		await settle(30);

		expect(await textOf(MOVED)).toBe(TRIP);
	});
});

describe("a change after which nobody can say what a guest may open", () => {
	const PLAN = "plans/packing.md";

	/** The next look for a note's place fails. */
	function failOnce(): void {
		vi.spyOn(served.vault.trail, "place").mockRejectedValueOnce(
			new Error("git took too long"),
		);
	}

	it("closes the guest's note, and still counts for everybody else", async () => {
		const open = await openAs(await guest());
		failOnce();

		const status = await served.write({ path: PLAN, content: "# Packing\n" });

		expect(status).toBe(201);
		expect(await open.closed).toBe(COLLAB_CLOSE.revoked);
		expect(await notes.docIdOf(PLAN)).not.toBe("");
		const found = await served.json<SearchResponse>({
			path: `${ROUTES.search}?q=Packing`,
		});
		expect(found.results.map(({ path }) => path)).toEqual([PLAN]);
	});

	it("lets the guest in again as soon as it can be said", async () => {
		const credential = await guest();
		const { closed } = await openAs(credential);
		failOnce();
		await served.rename(NOTE, MOVED);
		await closed;

		const docId = await notes.docIdOf(MOVED);
		const open = await notes.openWithHeader({ docId, credential });
		await open.provider.whenSynced();

		expect(open.text()).toContain("Trip to Norway");
	});
});

describe("taking access away after a rename", () => {
	const revoke = (
		grants: DatedGrant[],
		at?: string,
	): Promise<AccessRevocationResult> =>
		served.post({
			path: ROUTES.accessRevocations,
			body: { subject: "guest-1", grants, at },
		});

	it("closes the open note under its new name", async () => {
		const open = await openAs(await guest());
		await served.rename(NOTE, MOVED);

		expect(await revoke([])).toEqual({ closed: 1 });

		expect(await open.closed).toBe(COLLAB_CLOSE.revoked);
	});

	it("leaves the note open that the guest keeps, named as it was shared", async () => {
		const at = await served.head();
		const open = await openAs(await guest());
		await served.rename(NOTE, MOVED);

		expect(await revoke([{ scope: NOTE, role: "editor" }], at)).toEqual({
			closed: 0,
		});

		expect(await staysOpen(open)).toBe(true);
	});

	it("closes the editor's note when only viewing is left", async () => {
		const at = await served.head();
		const writing = await openAs(await guest());
		const reading = await openAs(await guest(), "read");
		await served.rename(NOTE, MOVED);

		expect(await revoke([{ scope: NOTE, role: "viewer", at }])).toEqual({
			closed: 1,
		});

		expect(await writing.closed).toBe(COLLAB_CLOSE.revoked);
		expect(await staysOpen(reading)).toBe(true);
	});

	it("refuses remaining notes that name no commit", async () => {
		await expect(
			revoke([{ scope: NOTE, role: "viewer" }], "HEAD"),
		).rejects.toThrow("400");
	});
});

describe("the change feed of a guest", () => {
	interface Listening {
		/** The paths of every event that names some. */
		heard: () => string[][];
		stop: () => void;
	}

	async function listen(credential: string): Promise<Listening> {
		const controller = new AbortController();
		const { body } = await served.call({
			path: ROUTES.changes,
			credential,
			signal: controller.signal,
		});
		const events: ChangeEvent[] = [];
		const read = async (): Promise<void> => {
			const decoder = new TextDecoder();
			for await (const chunk of body as unknown as AsyncIterable<Uint8Array>)
				for (const line of decoder.decode(chunk).split("\n\n"))
					if (line) events.push(JSON.parse(line.replace("data: ", "")));
		};
		read().catch(() => {});
		await expect.poll(() => events.length).toBe(1);
		return {
			heard: () => events.flatMap(({ paths }) => (paths ? [paths] : [])),
			stop: () => controller.abort(),
		};
	}

	it("tells of the note under its new name, and never of the one in its old place", async () => {
		const { heard, stop } = await listen(await guest());

		await served.rename(NOTE, MOVED);
		await served.write({ path: NOTE, content: SALARIES });
		await served.write({ path: OTHER, content: `${SALARIES}\nMore.\n` });
		await served.write({ path: MOVED, content: `${TRIP}\nMore.\n` });

		await expect.poll(() => heard().length).toBe(2);
		expect(heard()).toEqual([[MOVED], [MOVED]]);
		stop();
	});

	it("goes on when the note is deleted and restored", async () => {
		const { heard, stop } = await listen(await guest());

		const { checkpoint } = await served.remove(NOTE);
		await served.post({
			path: ROUTES.restore,
			body: { path: NOTE, checkpoint },
		});

		await expect.poll(() => heard().length).toBe(1);
		expect(heard()).toEqual([[NOTE]]);
		stop();
	});
});
