import { randomUUID } from "node:crypto";
import type { GitRepo } from "./gitRepo.ts";

/** As much text as is looked at in one go. */
const BATCH_BYTES = 2 * 1024 * 1024;
/** Longer than any note somebody writes. */
const MAX_TEXT_BYTES = 4 * 1024 * 1024;

/** The text of each blob, by its id. */
export async function readBlobs(
	repo: GitRepo,
	blobs: readonly string[],
): Promise<Map<string, string>> {
	if (blobs.length === 0) return new Map();
	// No note contains a marker made up for this one request.
	const marker = randomUUID();
	const { stdout } = await repo.run(
		["cat-file", `--batch=${marker}%(objectname)`],
		{ input: `${blobs.join("\n")}\n` },
	);
	return new Map(
		stdout
			.split(marker)
			.slice(1)
			.map((object) => {
				const headerEnd = object.indexOf("\n");
				return [object.slice(0, headerEnd), object.slice(headerEnd + 1, -1)];
			}),
	);
}

interface SizedBlob {
	readonly blob: string;
	readonly size: number;
}

async function sizesOf(
	repo: GitRepo,
	blobs: readonly string[],
): Promise<SizedBlob[]> {
	if (blobs.length === 0) return [];
	const { stdout } = await repo.run(
		["cat-file", "--batch-check=%(objectname) %(objectsize)"],
		{ input: `${blobs.join("\n")}\n` },
	);
	return stdout
		.split("\n")
		.filter(Boolean)
		.map((line) => line.split(" "))
		.map(([blob = "", size]) => ({ blob, size: Number(size) }));
}

/** Splits the blobs into batches of a few megabytes. */
function batchesOf(blobs: readonly SizedBlob[]): string[][] {
	const batches: string[][] = [];
	let room = -1;
	for (const { blob, size } of blobs) {
		if (size > room) {
			batches.push([]);
			room = BATCH_BYTES;
		}
		batches.at(-1)?.push(blob);
		room -= size;
	}
	return batches;
}

/**
 * The texts of many blobs, a batch at a time, so that they never fill the memory and other
 * requests get their turn. A text longer than any note is null: it is not worth reading.
 */
export async function* readBlobsInBatches(
	repo: GitRepo,
	blobs: Iterable<string>,
): AsyncGenerator<ReadonlyMap<string, string | null>> {
	const sized = await sizesOf(repo, [...new Set(blobs)]);
	const tooLong = sized.filter(({ size }) => size > MAX_TEXT_BYTES);
	yield new Map(tooLong.map(({ blob }) => [blob, null]));
	const readable = sized.filter(({ size }) => size <= MAX_TEXT_BYTES);
	for (const batch of batchesOf(readable)) yield await readBlobs(repo, batch);
}
