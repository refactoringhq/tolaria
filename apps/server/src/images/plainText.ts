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

	/** Whether this text has the path of `image` in it, or what could be a shorter way to it. */
	names(image: PlainText): boolean {
		return this.has(image) || this.mayHave(image);
	}

	private has(image: PlainText): boolean {
		if (this.text.includes(image.text)) return true;
		return image
			.ends()
			.some((end) => LEADS.some((lead) => this.text.includes(`${lead}${end}`)));
	}

	/** A sign that is not known is one outside ASCII: only a name with such signs can have it. */
	private mayHave(image: PlainText): boolean {
		if (!this.text.includes(OTHER_SIGNS)) return false;
		return NOT_ASCII.test(image.text) && this.blurred().has(image.blurred());
	}

	/** The path without its first folder, without the first two, and so on: `a/b/c`, `b/c`, `c`. */
	private ends(): string[] {
		const segments = this.text.split("/").slice(1);
		return segments.map((_, index) => segments.slice(index).join("/"));
	}

	private blurred(): PlainText {
		return new PlainText(this.text.replace(ALL_NOT_ASCII, OTHER_SIGNS));
	}
}
