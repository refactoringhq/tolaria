import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitRepo } from "../src/gitRepo.ts";
import {
	blobsOf,
	type FileVersion,
	FileVersions,
} from "../src/images/fileVersions.ts";
import { hasStayed } from "../src/images/imageFiles.ts";
import { type Files, GitVault } from "./gitVault.ts";

// TOL-659: what git says about the versions of one file. An image in a shared note stands or falls
// with it, so no version may be missing, and none may be taken for another one.

const NOTE = "plans/trip.md";
const LOGO = "attachments/logo.png";

let there: GitVault;

beforeEach(async () => {
	there = await GitVault.open();
});

afterEach(() => {
	vi.restoreAllMocks();
	return there.close();
});

const repo = (): GitRepo => there.vault.readBy((opened) => opened);

/** One commit made with git. Says which one it is. */
async function commit(files: Files): Promise<string> {
	await there.withGit(files);
	return there.head();
}

async function versionsOf(path: string): Promise<readonly FileVersion[]> {
	const file = { path, commit: await there.head() };
	return new FileVersions(repo()).upTo(file);
}

/** The desktop's own commit and one of the server, which the desktop then merges in its own way. */
async function merged(way: readonly string[]): Promise<{
	desktop: string;
	server: string;
}> {
	const { desktop } = there.fixture;
	await there.pullThere();
	await there.commitThere({ [NOTE]: "on the desktop" });
	const onDesktop = await desktop.run(["rev-parse", "HEAD"]);
	await there.save({ [NOTE]: "on the server" });
	const onServer = await there.head();
	await desktop.run(["fetch", "-q", "hub"]);
	await desktop.run(["merge", "-q", "--no-edit", ...way, "hub/main"]);
	await there.pushThere();
	await there.vault.syncNow();
	return { desktop: onDesktop.stdout.trim(), server: onServer };
}

describe("the versions of a file", () => {
	it("come in their order, with where each goes on from", async () => {
		const first = await commit({ [NOTE]: "one" });
		await commit({ "other.md": "something else" });
		const second = await commit({ [NOTE]: "two" });
		const third = await commit({ [NOTE]: null });
		const fourth = await commit({ [NOTE]: "one" });
		const versions = await versionsOf(NOTE);
		expect(versions.map(({ id, previous }) => [id, ...previous])).toEqual([
			[first],
			[second, first],
			[third, second],
			[fourth, third],
		]);
		const [one, two, gone, again] = versions.map(({ blob }) => blob);
		expect(gone).toBeNull();
		expect(again).toBe(one);
		expect(two).not.toBe(one);
	});

	it("say who made them", async () => {
		await commit({ [NOTE]: "one" });
		await there.save({ [NOTE]: "two" });
		const versions = await versionsOf(NOTE);
		const server = repo().committerEmail;
		expect(versions.map(({ committer }) => committer)).toEqual([
			"desktop@tolaria.invalid",
			server,
		]);
		expect(versions.at(-1)?.message.trim()).toBe(`Update ${NOTE}`);
	});

	it("have a side that a merge threw away among them", async () => {
		await commit({ [NOTE]: "one" });
		const { desktop, server } = await merged(["-s", "ours"]);
		const versions = await versionsOf(NOTE);
		const ids = versions.map(({ id }) => id);
		expect(ids).toContain(desktop);
		expect(ids).toContain(server);
		const last = versions.at(-1);
		expect([...(last?.previous ?? [])].sort()).toEqual(
			[desktop, server].sort(),
		);
	});

	it("are none for a path that never had a file", async () => {
		expect(await versionsOf("never/there.md")).toEqual([]);
	});

	it("are only read again when the file changed", async () => {
		await commit({ [NOTE]: "one" });
		const versions = new FileVersions(repo());
		const reading = vi.spyOn(repo(), "run");
		const logs = (): number =>
			reading.mock.calls.filter(([args]) => args.at(0) === "log").length;
		const read = async (): Promise<number> =>
			(await versions.upTo({ path: NOTE, commit: await there.head() })).length;
		expect(await read()).toBe(1);
		await commit({ "other.md": "something else" });
		expect(await read()).toBe(1);
		expect(logs()).toBe(1);
		await commit({ [NOTE]: "two" });
		expect(await read()).toBe(2);
		expect(logs()).toBe(2);
	});

	it("are read again for a commit that doesn’t go on from the last one", async () => {
		const first = await commit({ [NOTE]: "one" });
		const second = await commit({ [NOTE]: "two" });
		const versions = new FileVersions(repo());
		expect(await versions.upTo({ path: NOTE, commit: second })).toHaveLength(2);
		expect(await versions.upTo({ path: NOTE, commit: first })).toHaveLength(1);
	});
});

describe("the content of files", () => {
	it("is told for each of them, also when some aren’t there", async () => {
		const head = await commit({ [NOTE]: "one", "b c.md": "one" });
		const paths = ["none.md", NOTE, "", "plans", "a\nb.md", "b c.md"];
		const files = paths.map((path) => ({ path, commit: head }));
		const [none, note, root, folder, twoLines, spaced] = await blobsOf(
			repo(),
			files,
		);
		expect(note).toMatch(/^[0-9a-f]{40}$/u);
		expect(spaced).toBe(note);
		expect([none, root, folder, twoLines]).toEqual([null, null, null, null]);
		expect(await blobsOf(repo(), [])).toEqual([]);
	});
});

describe("whether an image stayed since it was put into a note", () => {
	const stayed = async (...since: string[]): Promise<boolean> =>
		hasStayed(repo(), { path: LOGO, commit: await there.head() }, since);

	it("is so when only its content changed", async () => {
		const since = await commit({ [LOGO]: "the logo" });
		await commit({ [LOGO]: "a new logo" });
		await commit({ "other.md": "something else" });
		expect(await stayed(since)).toBe(true);
	});

	it("is not so when it came later", async () => {
		const since = await there.head();
		await commit({ [LOGO]: "the logo" });
		expect(await stayed(since)).toBe(false);
	});

	it("is not so when it was deleted and came again", async () => {
		const since = await commit({ [LOGO]: "the logo" });
		await commit({ [LOGO]: null });
		expect(await stayed(since)).toBe(false);
		await commit({ [LOGO]: "the logo" });
		expect(await stayed(since)).toBe(false);
		expect(await stayed(await there.head())).toBe(true);
	});

	it("is not so when it had another name for a while", async () => {
		const since = await commit({ [LOGO]: "the logo" });
		await commit({ [LOGO]: null, "attachments/old.png": "the logo" });
		await commit({ [LOGO]: "the logo", "attachments/old.png": null });
		expect(await stayed(since)).toBe(false);
	});

	it("counts for all the places where it was put in", async () => {
		const early = await there.head();
		const since = await commit({ [LOGO]: "the logo" });
		expect(await stayed(since, early)).toBe(false);
		expect(await stayed()).toBe(true);
	});

	it("is not so when only one side of a merge had deleted it", async () => {
		const since = await commit({ [LOGO]: "the logo", [NOTE]: "one" });
		const { desktop } = there.fixture;
		await there.pullThere();
		await there.commitThere({ [LOGO]: null });
		await there.commitThere({ [LOGO]: "something private" });
		await there.save({ "other.md": "something else" });
		await desktop.run(["fetch", "-q", "hub"]);
		await desktop.run(["merge", "-q", "--no-edit", "hub/main"]);
		await there.pushThere();
		await there.vault.syncNow();
		expect(await stayed(since)).toBe(false);
	});
});
