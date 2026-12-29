import type { Access } from "../access.ts";
import type { LiveImages } from "../collab/liveWriters.ts";
import type { GitRepo } from "../gitRepo.ts";
import { isNote, type VaultPath } from "../paths.ts";
import { blobAt } from "../trail/commits.ts";
import type { StoredFile, Vault } from "../vault.ts";
import { blobsOf, type FileAt } from "./fileVersions.ts";
import { hasStayed } from "./imageFiles.ts";
import { CLOSED } from "./imageStanding.ts";
import { ImageTrail, TrailTooLong } from "./imageTrail.ts";
import { NoteImages } from "./noteImages.ts";

/** A note somebody was given, and what is in it for those who have it open right now. */
interface HeldNote {
	readonly path: string;
	readonly live: LiveImages | null;
}

/** The vault between two changes: everything is decided for this one commit. */
interface Moment {
	readonly commit: string;
	readonly notes: readonly HeldNote[];
}

/** A note as it is in the commit of a moment. */
interface SavedNote extends HeldNote {
	/** The text of its file. */
	readonly blob: string | null;
}

type LiveReader = (path: VaultPath) => Promise<LiveImages | null>;

export interface SharedImagesParts {
	readonly vault: Vault;
	readonly repo: GitRepo;
	/** What an open note shows. Asked between two changes of the vault, so it must not wait for one. */
	readonly liveIn: LiveReader;
	/** How many notes one question may read the history of. */
	readonly maxNotes?: number;
}

/** How often a decision is made anew when the image is replaced right after it. */
const ATTEMPTS = 2;
/** So many images of a note are looked up in its history at once. */
const TOGETHER = 50;

/** The image with others of the same note, so that a page full of them reads the history once. */
function askedWith(image: string, shown: ReadonlySet<string>): string[] {
	const all = [...shown].sort();
	const start = Math.floor(all.indexOf(image) / TOGETHER) * TOGETHER;
	return all.slice(start, start + TOGETHER);
}

/** A history that is too long for one question stays closed until the next ones got through it. */
function notYet(error: unknown): boolean {
	if (error instanceof TrailTooLong) return false;
	throw error;
}

/**
 * The images that come with single notes (TOL-659, ADR 0357). Whoever may edit a note can write
 * the address of any image into it, so what a note shows opens nothing by itself. It opens those
 * images that somebody with the whole vault put into it, by its history or while it is open.
 */
export class SharedImages {
	private readonly vault: Vault;
	private readonly repo: GitRepo;
	private readonly liveIn: LiveReader;
	private readonly images: NoteImages;
	private readonly trail: ImageTrail;

	constructor({ vault, repo, liveIn, maxNotes }: SharedImagesParts) {
		this.vault = vault;
		this.repo = repo;
		this.liveIn = liveIn;
		this.images = new NoteImages(repo);
		this.trail = new ImageTrail(repo, this.images, maxNotes);
	}

	/**
	 * The image at a path for somebody whose access is `now`, or null when none of their notes
	 * opens it. That is decided before anybody looks whether there is such an image.
	 */
	async read(
		image: VaultPath,
		now: () => Promise<Access>,
	): Promise<StoredFile | null> {
		for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
			const blob = await this.blobFor(image, await this.moment(now));
			if (!blob) return null;
			const file = await this.readStill(image, blob);
			if (file) return file;
		}
		return null;
	}

	/** While a note is saved, its new images are neither in the open note nor in a commit. */
	private moment(now: () => Promise<Access>): Promise<Moment> {
		return this.vault.unchanged(async () => {
			const { grants } = await now();
			const paths = grants
				.map(({ scope }) => scope as VaultPath)
				.filter(isNote);
			const notes: HeldNote[] = [];
			for (const path of paths)
				notes.push({ path, live: await this.liveIn(path) });
			return { commit: await this.vault.head(), notes };
		});
	}

	private async blobFor(
		image: VaultPath,
		{ commit, notes }: Moment,
	): Promise<string | null> {
		const wanted = { path: image, commit };
		for (const note of await this.naming(wanted, notes)) {
			if (await this.opens(note, wanted).catch(notYet))
				return blobAt(this.repo, { tree: commit, path: image });
		}
		return null;
	}

	/** The notes that have the image's address in them. */
	private async naming(
		{ path: image, commit }: FileAt,
		notes: readonly HeldNote[],
	): Promise<SavedNote[]> {
		const files = notes.map(({ path }) => ({ path, commit }));
		const blobs = await blobsOf(this.repo, files);
		const texts = blobs.flatMap((blob) => blob ?? []);
		const named = await this.images.named(texts, [image]);
		return notes.flatMap((note, index) => {
			const blob = blobs.at(index) ?? null;
			const isNamed = named.get(blob ?? "")?.has(image);
			return isNamed || note.live?.shown.has(image) ? [{ ...note, blob }] : [];
		});
	}

	/** Whether whoever has the note may see an image because of it. */
	private async opens(
		{ path, blob, live }: SavedNote,
		image: FileAt,
	): Promise<boolean> {
		const saved = blob ? await this.images.shown(blob) : [];
		const shown = new Set([...saved, ...(live?.shown ?? [])]);
		if (!shown.has(image.path)) return false;
		const standings = await this.trail.standings(
			{ path, commit: image.commit },
			askedWith(image.path, shown),
		);
		const standing = standings.get(image.path) ?? CLOSED;
		if (standing.kind === "closed") return false;
		if (live?.brought.has(image.path)) return true;
		return (
			standing.kind === "open" && hasStayed(this.repo, image, standing.since)
		);
	}

	/** The file, as long as it is the one that was decided on. */
	private readStill(
		image: VaultPath,
		blob: string,
	): Promise<StoredFile | null> {
		return this.vault.unchanged(async () => {
			const tree = await this.vault.head();
			const there = await blobAt(this.repo, { tree, path: image });
			return there === blob ? this.vault.read(image) : null;
		});
	}
}
