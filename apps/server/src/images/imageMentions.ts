import { PlainText, READINGS, type Reading } from "./plainText.ts";

/**
 * Whether a note's text names an image of the vault in any way (TOL-659, ADR 0357). What a guest
 * writes has to be found in every form that a save, the editor or the desktop app could turn into
 * a picture later: in code or as a wikilink, with entities, percent signs or backslashes, and with
 * signs nobody sees. Finding an image that is not meant closes it; that never opens any.
 */

/** Where an image is in the vault, from its top folder on. */
type ImagePath = string;

/** Without any of these, a text says what it means. */
const HIDES_SOMETHING = /[&%\\\p{Cf}]/u;
const PLAIN_NAME = /^[!-$'-[\]-~]+$/u;

/** A note's text, prepared for asking which images it names. */
export class ImageMentions {
	private readonly text: string;
	private readonly hidesSomething: boolean;
	private lowerCase: string | null = null;
	private readonly plain = new Map<Reading, PlainText | null>();

	constructor(text: string) {
		this.text = text;
		this.hidesSomething = HIDES_SOMETHING.test(text);
	}

	/** Whether the text names the image in any way. */
	has(image: ImagePath): boolean {
		if (this.text.includes(image)) return true;
		if (this.isPlainlyMissing(image)) return false;
		return READINGS.some((reading) => this.namesAs(reading, image));
	}

	/** Every form of an address ends in the file's name, so most images are ruled out at once. */
	private isPlainlyMissing(image: ImagePath): boolean {
		const name = image.split("/").at(-1) ?? "";
		if (this.hidesSomething || !PLAIN_NAME.test(name)) return false;
		this.lowerCase ??= this.text.toLowerCase();
		return !this.lowerCase.includes(name.toLowerCase());
	}

	/** What nobody can read to its end may name anything. */
	private namesAs(reading: Reading, image: ImagePath): boolean {
		const text = this.read(reading);
		const path = PlainText.of({ text: image, reading });
		return !text || !path || text.names(path);
	}

	private read(reading: Reading): PlainText | null {
		const known = this.plain.get(reading);
		if (known !== undefined) return known;
		const text = PlainText.of({ text: this.text, reading });
		this.plain.set(reading, text);
		return text;
	}
}
