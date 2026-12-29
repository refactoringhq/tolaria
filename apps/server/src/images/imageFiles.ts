import type { GitRepo } from "../gitRepo.ts";
import { blobAt } from "../trail/commits.ts";
import type { FileAt } from "./fileVersions.ts";

/** Whether a commit after `from` took the file away, or put it where there was none. */
async function cameOrWent(
	repo: GitRepo,
	{ path, commit }: FileAt,
	from: string,
): Promise<boolean> {
	const { stdout } = await repo.run([
		"log",
		"-1",
		"--full-history",
		"--diff-filter=AD",
		"--format=%H",
		`${from}..${commit}`,
		"--",
		path,
	]);
	return stdout !== "";
}

/**
 * Whether the image at a path is still the one that was there when it was put into a note, in
 * each of the commits `since`. A file that came later under the same name is another one, which
 * nobody put into the note. Changing the picture itself is fine.
 */
export async function hasStayed(
	repo: GitRepo,
	image: FileAt,
	since: Iterable<string>,
): Promise<boolean> {
	for (const from of since) {
		const there = await blobAt(repo, { tree: from, path: image.path });
		if (!there || (await cameOrWent(repo, image, from))) return false;
	}
	return true;
}

/** The image where it was last, up to a commit in which it may be gone; null when it never was there. */
export async function lastThere(
	repo: GitRepo,
	image: FileAt,
): Promise<FileAt | null> {
	const { path, commit } = image;
	if (await blobAt(repo, { tree: commit, path })) return image;
	const { stdout } = await repo.run([
		"log",
		"-1",
		"--full-history",
		"--diff-filter=D",
		"--format=%P",
		commit,
		"--",
		path,
	]);
	const parent = stdout.trim();
	return parent ? { path, commit: parent } : null;
}
