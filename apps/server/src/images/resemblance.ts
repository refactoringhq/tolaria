import { readBlobs, readBlobsInBatches } from "../blobs.ts";
import { BoundedMap } from "../boundedMap.ts";
import type { GitRepo } from "../gitRepo.ts";
import { likeness, noteTextOf } from "../trail/noteText.ts";

/** How many pairs of texts are remembered. */
const MAX_KNOWN = 20_000;
/** A text that is too long to be compared could be any. */
const ANY_TEXT = 1;

/** How much the texts of notes resemble each other, from 0 to 1. What was compared stays known. */
export class Resemblance {
	private readonly repo: GitRepo;
	private readonly known = new BoundedMap<number>(MAX_KNOWN);

	constructor(repo: GitRepo) {
		this.repo = repo;
	}

	/** How much each of the other texts resembles this one. */
	async of(
		blob: string,
		others: readonly string[],
	): Promise<ReadonlyMap<string, number>> {
		const found = new Map<string, number>();
		for (const other of others) {
			const known = this.known.get(`${blob} ${other}`);
			if (known !== undefined) found.set(other, known);
		}
		const unknown = others.filter((other) => !found.has(other));
		if (unknown.length > 0) await this.compare(blob, unknown, found);
		return found;
	}

	private async compare(
		blob: string,
		others: readonly string[],
		found: Map<string, number>,
	): Promise<void> {
		const text = (await readBlobs(this.repo, [blob])).get(blob) ?? "";
		const words = noteTextOf(text);
		for await (const texts of readBlobsInBatches(this.repo, others)) {
			for (const [other, content] of texts) {
				const alike =
					content === null ? ANY_TEXT : likeness(words, noteTextOf(content));
				this.known.set(`${blob} ${other}`, alike);
				found.set(other, alike);
			}
		}
	}
}
