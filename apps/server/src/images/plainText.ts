/**
 * What a text says once nothing in it is hidden (TOL-659, ADR 0357): without entities, percent
 * signs, backslashes, signs nobody sees and differences in case, so that two ways to write the same
 * address are the same text.
 */

/** Stands for one or more signs outside ASCII. */
const OTHER_SIGNS = "\uFFFC";

/** The named entities for signs of the keyboard, and those for blank or invisible signs. */
const ENTITIES = new Map([
	["amp", "&"],
	["apos", "'"],
	["ast", "*"],
	["bsol", "\\"],
	["colon", ":"],
	["comma", ","],
	["commat", "@"],
	["diacriticalgrave", "`"],
	["dollar", "$"],
	["equals", "="],
	["excl", "!"],
	["fjlig", "fj"],
	["grave", "`"],
	["gt", ">"],
	["hat", "^"],
	["lbrace", "{"],
	["lbrack", "["],
	["lcub", "{"],
	["lowbar", "_"],
	["lpar", "("],
	["lsqb", "["],
	["lt", "<"],
	["midast", "*"],
	["num", "#"],
	["percnt", "%"],
	["period", "."],
	["plus", "+"],
	["quest", "?"],
	["quot", '"'],
	["rbrace", "}"],
	["rbrack", "]"],
	["rcub", "}"],
	["rpar", ")"],
	["rsqb", "]"],
	["semi", ";"],
	["sol", "/"],
	["underbar", "_"],
	["verbar", "|"],
	["vert", "|"],
	["verticalline", "|"],
	...`tab newline nbsp nonbreakingspace shy zerowidthspace zwj zwnj nobreak lrm rlm ensp emsp
	emsp13 emsp14 numsp puncsp thinsp thinspace hairsp verythinspace mediumspace thickspace
	negativeverythinspace negativethinspace negativemediumspace negativethickspace applyfunction af
	invisibletimes it invisiblecomma ic`
		.split(/\s+/u)
		.map((name): [string, string] => [name, ""]),
]);

const NUMBERED_ENTITY = /&#(?:x[0-9a-f]{1,6}|\d{1,7});?/giu;
/** Some old names count without the semicolon, too. */
const NAMED_ENTITY = /&(?:[a-z][a-z0-9]*;|amp|lt|gt|quot|nbsp|shy)/giu;
const ASCII_BYTE = /%[0-7][0-9a-f]/giu;
const OTHER_BYTES = /(?:%[89a-f][0-9a-f])+/giu;
const ESCAPED_SIGN = /\\([!-/:-@[-`{-~])/gu;
const BACKSLASH = /\\/gu;
const UNSEEN = /[\s\p{Cf}\p{Cc}]+/gu;
const SLASHES = /\/{2,}/gu;
const NOT_ASCII = /\P{ASCII}/u;
const ALL_NOT_ASCII = /\P{ASCII}+/gu;

/** What an address may begin with when it leaves out the folder: `![[x.png]]`, `src="x.png"`, `./x.png`. */
const LEADS = ["[", "(", "<", '"', "'", "=", "]:", "./"];

/** Nobody writes an address in more layers than this by accident. */
const MAX_ROUNDS = 10;

const IMAGE_ENDING = /\.(?:avif|bmp|gif|jpe?g|png|svg|tiff?|webp)/giu;
/** How much of an address counts, from its end on. */
const REACH = 160;

interface Part {
	readonly start: number;
	end: number;
}

/**
 * All that counts in a text for the question which images it names: each ending of an image's name
 * with what is in front of it. Little of most texts is left, so that can be kept for later.
 */
export function aroundImages(text: string): string {
	const parts: Part[] = [];
	for (const found of text.matchAll(IMAGE_ENDING)) {
		const start = Math.max(0, found.index - REACH);
		const end = found.index + found[0].length;
		const last = parts.at(-1);
		if (last && start <= last.end) last.end = end;
		else parts.push({ start, end });
	}
	// Joined with something, they are a text of their own, which doesn't keep the whole one alive.
	const texts = parts.map(({ start, end }) => text.slice(start, end));
	return [...texts, ""].join("\n");
}

/** As much of an address as there surely is around images. */
export const endOf = (address: string): string => address.slice(-REACH);

/** One way to understand a text: it takes away one layer of what hides something. */
export type Reading = (text: string) => string;

/** `&#47;` and `&#x2F;`. */
const numbered: Reading = (entity) => {
	const digits = entity.replace(/[&#;]/gu, "").toLowerCase();
	const code = Number(digits.startsWith("x") ? `0${digits}` : digits);
	const isSurrogate = code >= 0xd800 && code <= 0xdfff;
	const isKnown = (code > 0 && code < 0x80) || code > 0x9f;
	return isKnown && !isSurrogate && code <= 0x10ffff
		? String.fromCodePoint(code)
		: OTHER_SIGNS;
};

/** `&sol;`. */
const named: Reading = (entity) => {
	const name = entity.slice(1).replace(";", "").toLowerCase();
	return ENTITIES.get(name) ?? OTHER_SIGNS;
};

/** `%2F`. */
const asciiByte: Reading = (byte) =>
	String.fromCharCode(Number.parseInt(byte.slice(1), 16));

/** `%C3%BC`. */
const otherBytes: Reading = (bytes) => {
	try {
		return decodeURIComponent(bytes);
	} catch {
		return bytes;
	}
};

const decoded: Reading = (text) =>
	text
		.replace(NUMBERED_ENTITY, (entity) => numbered(entity))
		.replace(NAMED_ENTITY, (entity) => named(entity))
		.replace(ASCII_BYTE, (byte) => asciiByte(byte))
		.replace(OTHER_BYTES, (bytes) => otherBytes(bytes));

/** A backslash is either there to keep a sign as it is, as in Markdown, or part of a Windows path. */
export const READINGS: readonly Reading[] = [
	(text) => decoded(text).replace(ESCAPED_SIGN, "$1"),
	(text) => decoded(text).replace(BACKSLASH, "/"),
];

const blurred: Reading = (text) => text.replace(ALL_NOT_ASCII, OTHER_SIGNS);

export class PlainText {
	private readonly text: string;

	private constructor(text: string) {
		this.text = text;
	}

	/** Null when there is no end to what the text hides. */
	static of(written: { text: string; reading: Reading }): PlainText | null {
		let current = written.text;
		for (let round = 0; round < MAX_ROUNDS; round++) {
			const next = written.reading(current);
			if (next === current) return PlainText.tidied(current);
			current = next;
		}
		return null;
	}

	private static tidied(text: string): PlainText {
		const seen = text.replace(BACKSLASH, "/").replace(UNSEEN, "");
		const sameCase = seen.normalize("NFC").toLowerCase();
		return new PlainText(sameCase.replace(SLASHES, "/"));
	}

	get size(): number {
		return this.text.length;
	}

	/** All that is needed of this text to say which images it names. */
	aroundImages(): PlainText {
		return new PlainText(aroundImages(this.text));
	}

	/** Whether this text has the path of `image` in it, or what could be a shorter way to it. */
	names(image: PlainText): boolean {
		const has = (address: string): boolean => this.text.includes(address);
		return (
			(has(image.name()) && image.addresses().some(has)) || this.mayName(image)
		);
	}

	/** A sign that is not known is one outside ASCII: only a name with such signs can have it. */
	private mayName(image: PlainText): boolean {
		const isPossible =
			this.text.includes(OTHER_SIGNS) && NOT_ASCII.test(image.text);
		if (!isPossible) return false;
		const text = blurred(this.text);
		return image
			.addresses()
			.filter((address) => NOT_ASCII.test(address))
			.some((address) => text.includes(blurred(address)));
	}

	/** What every address of the image ends with. */
	private name(): string {
		return endOf(this.text.slice(this.text.lastIndexOf("/") + 1));
	}

	/** The path `a/b/c`, and behind what an address may begin with also `b/c` and `c`. */
	private addresses(): string[] {
		const segments = this.text.split("/").slice(1);
		const ends = segments.map((_, index) => segments.slice(index).join("/"));
		const shorter = ends.flatMap((end) => LEADS.map((lead) => lead + end));
		return [this.text, ...shorter].map(endOf);
	}
}
