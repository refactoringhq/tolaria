import type { CommitWriters } from "../src/commitWriters.ts";
import { git } from "../src/git.ts";
import { ImageTrail } from "../src/images/imageTrail.ts";
import { NoteImages } from "../src/images/noteImages.ts";
import { vaultPath } from "../src/paths.ts";
import { type Files, GitVault } from "./gitVault.ts";

/** Who writes: the owner, a member of the vault, and somebody who was given one note. */
export const OWNER: CommitWriters = [{ access: "vault" }];
export const MEMBER: CommitWriters = [
	{ access: "vault", author: { name: "Mia", email: "mia@example.com" } },
];
export const GUEST: CommitWriters = [
	{ access: "note", author: { name: "Gina", email: "gina@example.com" } },
];

export const LOGO = "attachments/logo.png";
export const SALARY = "attachments/salary.png";
/** The same picture under another name. */
export const PAY = "attachments/pay.png";
/** A git commit that gives the picture its other name. */
export const RENAMED = { [SALARY]: null, [PAY]: "the salaries" };

export const showing = (...images: string[]): string =>
	images.map((image) => `![a picture](${image})\n`).join("\n");

export const trip = (...images: string[]): string => `# Trip to Norway

We take the night train from Oslo to Bergen on the fourth of June.
Anna books the cabin by the fjord, and Paul brings the boat.
On the last evening everybody cooks one dish from home.

${showing(...images)}`;

export const recipe = (...images: string[]): string => `# Bread

Mix the flour with water and salt, and let it rest over night.
Fold it four times in the morning, then wait until it has doubled.
Bake it in a hot pot, first with the lid on, then without.

${showing(...images)}`;

export const typo = (text: string): string =>
	text.replace("night train", "sleeper");

/** Which version of a note comes back, and who brings it back. */
interface Restored {
	path?: string;
	checkpoint: string;
	writers?: CommitWriters;
}

/** A vault with two pictures, and what its history says about them in each note. */
export class ImageHistory {
	readonly there: GitVault;
	private trail: ImageTrail;

	private constructor(there: GitVault) {
		this.there = there;
		this.trail = this.newTrail();
	}

	static async open(): Promise<ImageHistory> {
		const there = await GitVault.open();
		await there.withGit({ [LOGO]: "the logo", [SALARY]: "the salaries" });
		return new ImageHistory(there);
	}

	/** A trail that remembers nothing. */
	newTrail(maxNotes?: number): ImageTrail {
		return this.there.vault.readBy(
			(repo) => new ImageTrail(repo, new NoteImages(repo), maxNotes),
		);
	}

	/** How an image stands in the note that is at a path now: by what is known, and read anew. */
	async standing(image: string, path = "trip.md"): Promise<string> {
		const note = { path, commit: await this.there.head() };
		const known = (await this.trail.standings(note, [image])).get(image)?.kind;
		this.trail = this.newTrail();
		const found = (await this.trail.standings(note, [image])).get(image)?.kind;
		return known === found ? `${found}` : `${known}, but read anew ${found}`;
	}

	/** Brings an earlier version of a note back through this server. */
	async restore({
		path = "trip.md",
		checkpoint,
		writers = OWNER,
	}: Restored): Promise<void> {
		const { vault } = this.there;
		const file = vaultPath(path);
		const existing = await vault.read(file).catch(() => null);
		await vault.restore(
			file,
			checkpoint,
			existing ? { kind: "match", etag: existing.etag } : { kind: "absent" },
			writers,
		);
	}

	/** A note without pictures, in which a guest then wrote the address of the salaries. */
	async withGuestsAddress(): Promise<void> {
		const { there } = this;
		await there.save({ "trip.md": trip(), "bread.md": recipe() }, OWNER);
		await there.save({ "trip.md": trip(SALARY) }, GUEST);
	}

	/** A commit made with git that says of itself that this server made it. */
	async claimed(subject: string, files: Files): Promise<void> {
		const { there } = this;
		await there.pullThere();
		await there.commitThere(files);
		await git(
			there.fixture.desktop.dir,
			["commit", "-q", "--amend", "-m", subject],
			{
				env: {
					GIT_COMMITTER_NAME: "This server",
					GIT_COMMITTER_EMAIL: there.vault.readBy(
						(repo) => repo.committerEmail,
					),
				},
			},
		);
		await there.pushThere();
		await there.vault.syncNow();
	}

	/** A save of the note that crosses a change from elsewhere. Says where the other version is then. */
	async crossing(
		[saved, elsewhere]: [string, string],
		writers: CommitWriters,
	): Promise<string> {
		const { there } = this;
		await there.restart({ pushDebounceMs: 60_000 });
		this.trail = this.newTrail();
		await there.pullThere();
		await there.save({ "trip.md": saved }, writers);
		await there.commitThere({ "trip.md": elsewhere });
		await there.pushThere();
		await there.vault.syncNow();
		const { files } = await there.vault.list();
		return files.find(({ path }) => path.includes("conflict"))?.path ?? "";
	}
}
