import fs from "node:fs";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import git from "isomorphic-git";
import { afterEach, describe, expect, it } from "vitest";
import { createGitVault } from "./gitVault";

const author = { name: "Test Author", email: "qa@example.invalid" };
const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

/** Like the Expo adapter: every file stats as 0o100644, whatever its bits. */
function withoutExecutableBit() {
	const strip =
		(stat: (path: string) => Promise<fs.Stats>) => async (path: string) => {
			const stats = await stat(path);
			if (!stats.isFile()) return stats;
			return Object.assign(Object.create(Object.getPrototypeOf(stats)), stats, {
				mode: 0o100644,
			});
		};
	return {
		promises: {
			...fs.promises,
			stat: strip(fs.promises.stat),
			lstat: strip(fs.promises.lstat),
		},
	};
}

async function repositoryWithExecutable() {
	const dir = await mkdtemp(join(tmpdir(), "tolaria-git-mode-"));
	roots.push(dir);
	await git.init({ fs, dir, defaultBranch: "main" });
	await writeFile(join(dir, "note.md"), "# Note\n");
	await writeFile(join(dir, "manual.pdf"), "%PDF-1.4\n");
	await chmod(join(dir, "manual.pdf"), 0o755);
	await git.add({ fs, dir, filepath: "." });
	await git.commit({ fs, dir, author, message: "Initial" });
	return dir;
}

async function headMode(dir: string, filepath: string) {
	const oid = await git.resolveRef({ fs, dir, ref: "HEAD" });
	const { tree } = await git.readTree({ fs, dir, oid });
	return tree.find((entry) => entry.path === filepath)?.mode;
}

describe("executable modes on a filesystem without the executable bit", () => {
	it("keeps tracked executable files executable when committing other edits", async () => {
		const dir = await repositoryWithExecutable();
		expect(await headMode(dir, "manual.pdf")).toBe("100755");
		await writeFile(join(dir, "note.md"), "# Note\n\nEdited on the phone.\n");

		const vault = createGitVault({ fs: withoutExecutableBit(), dir });
		const result = await vault.checkpoint(author);

		expect(result.changedFiles).toBe(1);
		expect(await headMode(dir, "manual.pdf")).toBe("100755");
	});

	it("keeps the mode of an edited executable file", async () => {
		const dir = await repositoryWithExecutable();
		await writeFile(join(dir, "manual.pdf"), "%PDF-1.4\n% edited\n");

		const vault = createGitVault({ fs: withoutExecutableBit(), dir });
		await vault.checkpoint(author);

		expect(await headMode(dir, "manual.pdf")).toBe("100755");
	});

	it("keeps executable modes when a large edit stages the whole tree", async () => {
		const dir = await repositoryWithExecutable();
		for (let index = 0; index < 20; index += 1)
			await writeFile(join(dir, `note-${index}.md`), `# Note ${index}\n`);

		const vault = createGitVault({ fs: withoutExecutableBit(), dir });
		expect((await vault.checkpoint(author)).changedFiles).toBe(20);

		expect(await headMode(dir, "manual.pdf")).toBe("100755");
	});

	it("treats an untouched vault as clean", async () => {
		const dir = await repositoryWithExecutable();
		const vault = createGitVault({ fs: withoutExecutableBit(), dir });

		await expect(vault.requireClean()).resolves.toMatchObject({
			changedFiles: 0,
		});
		expect((await vault.checkpoint(author)).changedFiles).toBe(0);
	});
});
