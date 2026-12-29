import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { CommitWriters } from "../src/commitWriters.ts";
import { vaultPath } from "../src/paths.ts";
import type { Vault, VaultOptions } from "../src/vault.ts";
import { createFixture, type Fixture, text } from "./helpers.ts";

/** Contents by path; null takes the file away. */
export type Files = Record<string, string | null>;

/** The vault of a server, with a second clone where people change the same files with git. */
export class GitVault {
	readonly fixture: Fixture;
	vault: Vault;

	private constructor(fixture: Fixture, vault: Vault) {
		this.fixture = fixture;
		this.vault = vault;
	}

	static async open(): Promise<GitVault> {
		const fixture = await createFixture();
		return new GitVault(fixture, await GitVault.serve(fixture));
	}

	private static serve(
		fixture: Fixture,
		options: Partial<VaultOptions> = {},
	): Promise<Vault> {
		return fixture.openVault({ fetchIntervalMs: 0, ...options });
	}

	async close(): Promise<void> {
		await this.vault.idle();
		await this.fixture.cleanup();
	}

	/** A server that starts anew and remembers nothing but what is in the vault. */
	async restart(options?: Partial<VaultOptions>): Promise<void> {
		await this.vault.idle();
		this.vault = await GitVault.serve(this.fixture, options);
	}

	async head(): Promise<string> {
		return (await this.vault.info()).head;
	}

	/** Files written in the second clone and committed together. */
	async commitThere(files: Files): Promise<void> {
		const { desktop } = this.fixture;
		for (const [path, content] of Object.entries(files)) {
			const file = join(desktop.dir, path);
			await mkdir(dirname(file), { recursive: true });
			await (content === null ? rm(file) : writeFile(file, content));
		}
		await desktop.run(["add", "-A"]);
		await desktop.run(["commit", "-q", "-m", "desktop: several files"]);
	}

	pullThere(): Promise<unknown> {
		const pull = ["pull", "-q", "--no-rebase", "--no-edit"];
		return this.fixture.desktop.run(pull);
	}

	pushThere(): Promise<unknown> {
		return this.fixture.desktop.run(["push", "-q", "hub", "HEAD:main"]);
	}

	/** One commit made with git, as it arrives in the vault. */
	async withGit(files: Files): Promise<void> {
		await this.pullThere();
		await this.commitThere(files);
		await this.pushThere();
		await this.vault.syncNow();
	}

	/** Writes files through this server, each in a commit of its own. */
	async save(
		files: Record<string, string>,
		writers?: CommitWriters,
	): Promise<void> {
		for (const [path, content] of Object.entries(files)) {
			const existing = await this.vault.read(vaultPath(path)).catch(() => null);
			await this.vault.write(
				vaultPath(path),
				text(content),
				existing ? { kind: "match", etag: existing.etag } : { kind: "absent" },
				writers,
			);
		}
	}

	/** Renames notes through this server: the old name before the colon, the new one after it. */
	async rename(names: Record<string, string>): Promise<void> {
		for (const [from, to] of Object.entries(names))
			await this.vault.rename(vaultPath(from), vaultPath(to));
	}

	/** Deletes a file through this server and says which commit still had it. */
	async remove(path: string): Promise<string> {
		const head = await this.head();
		const { etag } = await this.vault.read(vaultPath(path));
		await this.vault.remove(vaultPath(path), etag);
		return head;
	}
}
