import type { NoteBlock } from "../../../../packages/markdown-yjs/src/index.ts";
import { attachmentImageType } from "../../../../packages/protocol/src/attachmentImages.ts";
import { webAttachmentPath } from "../../../../src/utils/vaultAttachments";
import { readBlobs, readBlobsInBatches } from "../blobs.ts";
import { BoundedMap } from "../boundedMap.ts";
import type { GitRepo } from "../gitRepo.ts";
import { noteCodec } from "../noteCodec.ts";
import { ImageMentions } from "./imageMentions.ts";

const MAX_KNOWN = 300;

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

function imagesNamed(
	text: string | null,
	images: readonly string[],
): ReadonlySet<string> {
	if (text === null) return new Set(images);
	const mentions = new ImageMentions(text);
	return new Set(images.filter((image) => mentions.has(image)));
}

/** What the versions of notes in the vault's history say about images. */
export class NoteImages {
	private readonly repo: GitRepo;
	private readonly shownIn = new BoundedMap<Promise<ReadonlySet<string>>>(
		MAX_KNOWN,
	);

	constructor(repo: GitRepo) {
		this.repo = repo;
	}

	/** Which of the images each of the texts names, in whatever form. */
	async named(
		blobs: Iterable<string>,
		images: readonly string[],
	): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
		const found = new Map<string, ReadonlySet<string>>();
		if (images.length === 0) return found;
		for await (const texts of readBlobsInBatches(this.repo, blobs)) {
			for (const [blob, text] of texts)
				found.set(blob, imagesNamed(text, images));
		}
		return found;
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
