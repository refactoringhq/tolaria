import {
	aroundImages,
	endOf,
	PlainText,
	READINGS,
	type Reading,
} from "./plainText.ts";

/**
 * Whether a note's text names an image of the vault in any way (TOL-659, ADR 0357). What a guest
 * writes has to be found in every form that a save, the editor or the desktop app could turn into
 * a picture later: in code or as a wikilink, with entities, percent signs or backslashes, and with
 * signs nobody sees. Finding an image that is not meant closes it; that never opens any.
 */

/** Where an image is in the vault, from its top folder on. */
type ImagePath = string;

interface ReadText {
	readonly reading: Reading;
	/** Null when nobody can read the text to its end. */
	readonly text: PlainText | null;
}

/** Which images of the vault one or more texts name. */
export interface Mentions {
	/** How much is kept to know it. */
	readonly size: number;
	has(image: ImagePath): boolean;
}

/** What can't be read to its end may name any image. */
export const ANY_IMAGE: Mentions = { size: 1, has: () => true };

/** More than this is no text with pictures, but one that is made to keep the server busy. */
const MAX_AROUND = 100_000;

function read(text: string, reading: Reading): ReadText {
	const found = PlainText.of({ text, reading })?.aroundImages();
	return { reading, text: found && found.size <= MAX_AROUND ? found : null };
}

/**
 * What a note's text says about images. It keeps no more of the text than it needs for that, so
 * the answers for the versions of a note can be remembered, and none is read twice.
 */
export class ImageMentions implements Mentions {
	/** The text as it is written. */
	private readonly written: string;
	private readonly plain: readonly ReadText[];
	readonly size: number;

	constructor(text: string) {
		this.written = aroundImages(text);
		this.plain = READINGS.map((reading) => read(text, reading));
		const sizes = this.plain.map((found) => found.text?.size ?? 0);
		this.size = sizes.reduce((sum, size) => sum + size, this.written.length);
	}

	/** Whether the text names the image in any way. */
	has(image: ImagePath): boolean {
		if (this.written.includes(endOf(image))) return true;
		return this.plain.some(({ reading, text }) => {
			const path = PlainText.of({ text: image, reading });
			return !text || !path || text.names(path);
		});
	}
}
