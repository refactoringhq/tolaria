import type { NoteBlock } from "../../../../packages/markdown-yjs/src/index.ts";
import { attachmentImageType } from "../../../../packages/protocol/src/attachmentImages.ts";
import { webAttachmentPath } from "../../../../src/utils/vaultAttachments";
import { readBlobs, readBlobsInBatches } from "../blobs.ts";
import { BoundedMap } from "../boundedMap.ts";
import type { GitRepo } from "../gitRepo.ts";
import { noteCodec } from "../noteCodec.ts";
import { ANY_IMAGE, ImageMentions, type Mentions } from "./imageMentions.ts";

const MAX_KNOWN = 300;
/** How many characters of the texts are kept, to say later which other images they name. */
const MAX_KEPT = 20_000_000;

/** The image of the vault an address in a note stands for, or null when it stands for none. */
export function vaultImage(url: unknown): string | null {
	const path = typeof url === "string" ? webAttachmentPath({ url }) : null;
	return path && attachmentImageType(path) ? path : null;
}

function imagesIn(blocks: readonly NoteBlock[]): string[] {
	return blocks.flatMap(({ type, props, children }) => {
		const image = type === "image" ? vaultImage(props.url) : null;
		return [...(image ? [image] : []), ...imagesIn(children)];
	});
}

/** The images of the vault that the editor shows in a note with this text. */
export async function imagesShown(text: string): Promise<ReadonlySet<string>> {
	const { blocks } = await noteCodec().parse(text);
	return new Set(imagesIn(blocks));
}

/** Longer than this, it would keep the server busy to write a text anew. */
const MAX_REWRITTEN = 500_000;
/** All texts but made-up ones stay as they are by then. */
const MAX_REWRITES = 5;

/**
 * What a text names after the editor or this server has written it anew, once or more often. What
 * said nothing before may be an address then: a formula in the form the editor keeps it in, or an
 * address with a comment in the middle.
 */
async function rewritten(text: string): Promise<Mentions> {
	if (text.length > MAX_REWRITTEN) return ANY_IMAGE;
	const forms: Mentions[] = [];
	let current = text;
	for (let round = 0; round < MAX_REWRITES; round++) {
		const next = await noteCodec().canonical(current);
		if (next === current) return together(forms);
		forms.push(new ImageMentions(next));
		current = next;
	}
	return ANY_IMAGE;
}

function together(forms: readonly Mentions[]): Mentions {
	return {
		size: forms.reduce((sum, form) => sum + form.size, 1),
		has: (image) => forms.some((form) => form.has(image)),
	};
}

const mentionsIn = (text: string | null): Mentions =>
	text === null ? ANY_IMAGE : new ImageMentions(text);

function keptMentions(): BoundedMap<Mentions> {
	return new BoundedMap(MAX_KEPT, ({ size }) => size);
}

interface BlobAndImage {
	readonly blob: string;
	readonly image: string;
}

/** What the versions of notes in the vault's history say about images. */
export class NoteImages {
	private readonly repo: GitRepo;
	private readonly shownIn = new BoundedMap<Promise<ReadonlySet<string>>>(
		MAX_KNOWN,
	);
	private readonly namedIn = keptMentions();
	private readonly hiddenIn = keptMentions();

	constructor(repo: GitRepo) {
		this.repo = repo;
	}

	/** Which of the images each of the texts names, in whatever form. Each text is read once. */
	async named(
		blobs: Iterable<string>,
		images: readonly string[],
	): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
		const found = new Map<string, ReadonlySet<string>>();
		if (images.length === 0) return found;
		const add = (blob: string, mentions: Mentions): void => {
			found.set(blob, new Set(images.filter((image) => mentions.has(image))));
		};
		const unread: string[] = [];
		for (const blob of new Set(blobs)) {
			const mentions = this.namedIn.get(blob);
			if (mentions) add(blob, mentions);
			else unread.push(blob);
		}
		for await (const texts of readBlobsInBatches(this.repo, unread)) {
			for (const [blob, text] of texts) {
				const mentions = mentionsIn(text);
				this.namedIn.set(blob, mentions);
				add(blob, mentions);
			}
		}
		return found;
	}

	/** Whether the text names the image once it is written anew, though it doesn't look so now. */
	async hides({ blob, image }: BlobAndImage): Promise<boolean> {
		const known = this.hiddenIn.get(blob);
		if (known) return known.has(image);
		const mentions = await rewritten(await this.text(blob));
		this.hiddenIn.set(blob, mentions);
		return mentions.has(image);
	}

	/** The images a note with this text shows. */
	shown(blob: string): Promise<ReadonlySet<string>> {
		const known = this.shownIn.get(blob);
		if (known) return known;
		const reading = this.text(blob).then(imagesShown);
		this.shownIn.set(blob, reading);
		reading.catch(() => this.shownIn.delete(blob));
		return reading;
	}

	async text(blob: string): Promise<string> {
		return (await readBlobs(this.repo, [blob])).get(blob) ?? "";
	}
}
