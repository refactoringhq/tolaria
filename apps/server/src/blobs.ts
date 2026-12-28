import { randomUUID } from "node:crypto";
import type { GitRepo } from "./gitRepo.ts";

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
