import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as blobs from "../src/blobs.ts";
import { blobsOf } from "../src/images/fileVersions.ts";
import { Resemblance } from "../src/images/resemblance.ts";
import { GitVault } from "./gitVault.ts";
import { recipe, trip, typo } from "./imageHistory.ts";

// TOL-659: how much two notes resemble each other says whether a text may have come from one into
// the other. A note that can't be compared counts as one that it may have come from.

let there: GitVault;

beforeEach(async () => {
	there = await GitVault.open();
});

afterEach(() => {
	vi.restoreAllMocks();
	return there.close();
});

/** The texts as they are in the vault's history. */
async function saved(...texts: string[]): Promise<string[]> {
	const paths = texts.map((_, index) => `${index}.md`);
	await there.withGit(
		Object.fromEntries(texts.map((text, index) => [`${index}.md`, text])),
	);
	const commit = await there.head();
	const files = paths.map((path) => ({ path, commit }));
	const found = await there.vault.readBy((repo) => blobsOf(repo, files));
	return found.map((blob) => blob ?? "");
}

const resemblance = (): Resemblance =>
	there.vault.readBy((repo) => new Resemblance(repo));

describe("how much notes resemble each other", () => {
	it("goes from nothing in common to the same words", async () => {
		const [note = "", ...others] = await saved(
			trip(),
			typo(trip()),
			recipe(),
			`${"Many words. ".repeat(400_000)}\n`,
		);
		const found = await resemblance().of(note, [note, ...others]);
		const [corrected, other, long] = others.map((blob) => found.get(blob));
		expect(found.get(note)).toBe(1);
		expect(corrected).toBeGreaterThan(0.8);
		expect(corrected).toBeLessThan(1);
		expect(other).toBeLessThan(0.5);
		// Nobody reads that one: it could be any.
		expect(long).toBe(1);
	});

	it("is found out once for each two of them", async () => {
		const [first = "", second = "", third = ""] = await saved(
			trip(),
			recipe(),
			typo(trip()),
		);
		const reading = vi.spyOn(blobs, "readBlobsInBatches");
		const between = resemblance();
		const [once, again] = [
			await between.of(first, [second]),
			await between.of(first, [second, third]),
		];
		expect(again.get(second)).toBe(once.get(second));
		const read = reading.mock.calls.flatMap(([, ids]) => [...ids]);
		expect(read).toEqual([second, third]);
	});
});
