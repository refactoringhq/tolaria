import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
	NoteCheckpoint,
	NoteHistoryResponse,
} from "../../../packages/protocol/src/index.ts";
import { commandsWhileHeld } from "./heldVault.ts";
import { datedTicket, SALARIES, ServedVault, TRIP } from "./servedVault.ts";

// TOL-658: a note may have the name another note had before. Whoever was given the one sees its
// versions, and never learns that the other was there, let alone what it said.

const NOTE = "plans/trip.md";
const LATER = `${TRIP}\nPaul also brings the tent.\n`;

let served: ServedVault;

beforeEach(async () => {
	served = await ServedVault.start();
});

afterEach(() => served.stop());

interface Holder {
	credential?: string;
}

/** The two kinds of guests: with a ticket that follows the note, and with one that names a path. */
async function guests(): Promise<string[]> {
	const grants = [{ scope: NOTE, role: "editor" as const }];
	return [
		datedTicket({ grants, at: await served.head() }),
		datedTicket({ grants }),
	];
}

async function versions({
	credential,
}: Holder = {}): Promise<NoteCheckpoint[]> {
	const path = `/v1/history/${NOTE}`;
	const { checkpoints } = await served.json<NoteHistoryResponse>({
		path,
		credential,
	});
	return checkpoints;
}

async function versionText(
	id: string,
	{ credential }: Holder = {},
): Promise<{ status: number; text: string }> {
	const path = `/v1/history/${NOTE}?checkpoint=${id}`;
	const response = await served.call({ path, credential });
	const text = await response.text();
	return { status: response.status, text: response.ok ? text : "" };
}

async function textsOf(
	checkpoints: NoteCheckpoint[],
	credential?: string,
): Promise<string[]> {
	const read = checkpoints.map(({ id }) => versionText(id, { credential }));
	return (await Promise.all(read)).map(({ text }) => text);
}

async function restore(id: string, { credential }: Holder): Promise<number> {
	const body = JSON.stringify({ path: NOTE, checkpoint: id });
	const init = { method: "POST", body, credential };
	const response = await served.call({ path: "/v1/restore", ...init });
	await response.arrayBuffer();
	return response.status;
}

describe("a note that has the name of an earlier one", () => {
	let earlier: string;

	beforeEach(async () => {
		await served.write({ path: NOTE, content: SALARIES });
		earlier = await served.head();
		await served.remove(NOTE);
		await served.write({ path: NOTE, content: TRIP });
		await served.write({ path: NOTE, content: LATER });
	});

	it("shows a guest its own versions only, and the owner all of them", async () => {
		const all = await versions();

		expect(all.map(({ id }) => id)).toContain(earlier);
		for (const credential of await guests()) {
			const own = await versions({ credential });

			expect(await textsOf(own, credential)).toEqual([LATER, TRIP]);
		}
	});

	it("does not show a guest the earlier note's text, whoever tells them its version", async () => {
		for (const credential of await guests())
			expect(await versionText(earlier, { credential })).toEqual({
				status: 404,
				text: "",
			});
		expect(await versionText(earlier)).toEqual({ status: 200, text: SALARIES });
	});

	it("goes back to its own versions for a guest who may edit, and to no other", async () => {
		const [, first] = await versions();

		for (const credential of await guests()) {
			expect(await restore(earlier, { credential })).toBe(404);
			expect(await served.read({ path: NOTE })).toEqual({
				status: 200,
				text: LATER,
			});
			expect(await restore(first.id, { credential })).toBe(200);
			expect((await served.read({ path: NOTE })).text).toBe(TRIP);
			await served.write({ path: NOTE, content: LATER });
		}
	});
});

it("a note that was deleted and restored shows a guest the versions from before", async () => {
	await served.write({ path: NOTE, content: TRIP });
	await served.write({ path: NOTE, content: LATER });
	const [credential] = await guests();
	const { checkpoint } = await served.remove(NOTE);
	await served.post({ path: "/v1/restore", body: { path: NOTE, checkpoint } });

	const own = await versions({ credential });

	expect(await textsOf(own, credential)).toEqual([LATER, LATER, TRIP]);
});

it("a note that was renamed has no versions under its old name for a guest", async () => {
	await served.write({ path: NOTE, content: TRIP });
	const before = await served.head();
	const [credential] = await guests();
	await served.rename(NOTE, "travel/norway.md");

	const response = await served.call({
		path: `/v1/history/${NOTE}`,
		credential,
	});

	expect(response.status).toBe(404);
	expect(await versionText(before, { credential })).toEqual({
		status: 404,
		text: "",
	});
});

describe("a note whose versions were made with git", () => {
	const DAYS = ["Monday", "Tuesday", "Wednesday"];
	const textOn = (day: string) => `${TRIP}\nThe ship leaves on ${day}.\n`;

	beforeEach(async () => {
		await served.write({ path: NOTE, content: TRIP });
		for (const day of DAYS) await served.commitWithGit({ [NOTE]: textOn(day) });
	});

	it("shows them to a guest, and nobody waits while they are followed", async () => {
		const [credential] = await guests();
		const commands = commandsWhileHeld(served.vault);

		const own = await versions({ credential });

		expect(own).toHaveLength(DAYS.length + 1);
		expect(commands).toEqual(["log"]);
	});

	it("shows and restores a single one without holding the vault for it", async () => {
		const [, , first] = await versions();
		const [credential] = await guests();
		const commands = commandsWhileHeld(served.vault);

		const { text } = await versionText(first.id, { credential });
		expect(text).toBe(textOn("Monday"));
		expect(await restore(first.id, { credential })).toBe(200);

		expect(commands.filter((command) => command === "grep")).toEqual([]);
	});
});

it("a note's versions do not tell a guest what else changed with it", async () => {
	const link = "See [[private/salaries]].\n";
	await served.write({ path: "private/salaries.md", content: SALARIES });
	await served.write({ path: NOTE, content: `${TRIP}\n${link}` });
	const [credential] = await guests();
	const [from, to] = ["private/salaries.md", "private/founders-pay.md"];
	const body = { from, to, rewriteLinks: true };
	await served.post({ path: "/v1/rename", body });
	await served.commitWithGit({ [NOTE]: LATER, "private/plan.md": "# Plan\n" });

	const all = await versions();
	const own = await versions({ credential });

	expect(all.map(({ message }) => message)).toEqual([
		"desktop: several files",
		`Rename ${from} to ${to}`,
		`Create ${NOTE}`,
	]);
	expect(own.map(({ id }) => id)).toEqual(all.map(({ id }) => id));
	for (const { message } of own) expect(message).toBe(`Update ${NOTE}`);
});
