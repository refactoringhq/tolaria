import { splitFrontmatter } from "../../../../src/utils/wikilinks";
import type { GitRepo } from "../gitRepo.ts";
import { ownTitle } from "../noteTitle.ts";
import { isNote, type VaultPath } from "../paths.ts";

/**
 * Telling from the text alone whether a note is still the same one. Notes made from one
 * template look alike, so only a note's own text counts: the parts no other note had.
 */

/** A note's text, prepared for comparing. */
export interface NoteText {
	/** What the note calls itself; null when only its file has a name. */
	readonly title: string | null;
	/** The content without its title, which a rename changes. */
	readonly text: string;
	/** What somebody wrote below the title and the properties. */
	readonly prose: string;
}

/** A note as it was before a commit. */
export interface OldNote {
	readonly path: VaultPath;
	readonly text: NoteText;
	/** The parts of its prose that no other note had. Properties say little: a type has the same. */
	readonly own: readonly string[];
}

/** Parts of a line shorter than this are only looked at in notes that have little else. */
const LONG_PIECE_BYTES = 12;
const SHORT_PIECE_BYTES = 3;
const MUCH_TEXT_BYTES = 200;
export const SOME_TEXT_BYTES = 40;
export const LITTLE_TEXT_BYTES = 12;
/** The longest parts are enough to know a note by, and git finds that many in one go. */
const MAX_PIECES = 60;
const PRACTICALLY_THE_SAME = 0.9;

const LINE_END = /\r\n|\r|\n/;
const TITLE_PROPERTY = /^title\s*:/;
const LINE_MARKERS = /^[\s>#*+-]+(?:\[[ xX]\]\s)?|^\d{1,9}[.)]\s/;
const SENTENCE_END = /(?<=[.!?])\s+|(?<=[。！？])/u;
/** Words; scripts without spaces between words count sign by sign. */
const WORD =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu;

function withoutHeading(body: string): string {
	const text = body.trimStart();
	if (!text.startsWith("# ")) return text;
	const [heading = ""] = text.split(LINE_END, 1);
	return text.slice(heading.length);
}

export function noteTextOf(content: string): NoteText {
	const [frontmatter, body] = splitFrontmatter(content);
	const properties = frontmatter
		.split(LINE_END)
		.filter((line) => !TITLE_PROPERTY.test(line));
	const prose = withoutHeading(body).trim();
	return {
		title: ownTitle(content),
		text: [...properties, prose].join("\n"),
		prose,
	};
}

export function bytesOf(pieces: readonly string[]): number {
	return pieces.reduce((sum, piece) => sum + Buffer.byteLength(piece), 0);
}

/** The sentences, headings and list items of a text. */
export function partsOf(prose: string): string[] {
	return prose
		.split(LINE_END)
		.flatMap((line) => line.replace(LINE_MARKERS, "").split(SENTENCE_END))
		.map((part) => part.trim())
		.filter((part) => part !== "" && !part.includes("\0"));
}

/** What a note may be known by, longest first. */
function piecesOf({ prose }: NoteText): string[] {
	const bySize = [...new Set(partsOf(prose))]
		.map((piece) => ({ piece, size: Buffer.byteLength(piece) }))
		.filter(({ size }) => size >= SHORT_PIECE_BYTES)
		.sort((a, b) => b.size - a.size);
	const long = bySize.filter(({ size }) => size >= LONG_PIECE_BYTES);
	const enough = bytesOf(long.map(({ piece }) => piece)) >= MUCH_TEXT_BYTES;
	return (enough ? long : bySize)
		.slice(0, MAX_PIECES)
		.map(({ piece }) => piece);
}

/** The parts of the note at `path` that no other note in the tree has. */
export async function ownPieces(
	repo: GitRepo,
	{ tree, path, text }: { tree: string; path: string; text: NoteText },
): Promise<string[]> {
	const pieces = piecesOf(text);
	if (pieces.length === 0) return [];
	const { stdout } = await repo.run(
		["grep", "-I", "-z", "-F", "-f", "-", tree, "--"],
		{ input: `${pieces.join("\n")}\n`, okCodes: [1] },
	);
	const elsewhere = stdout
		.split("\n")
		.map((line) => line.slice(tree.length + 1).split("\0"))
		.filter(([file = ""]) => file !== path && isNote(file))
		.map(([, line = ""]) => line)
		.join("\n");
	return pieces.filter((piece) => !elsewhere.includes(piece));
}

function wordsOf(text: string): Map<string, number> {
	const words = new Map<string, number>();
	for (const [word] of text.toLowerCase().matchAll(WORD)) {
		words.set(word, (words.get(word) ?? 0) + 1);
	}
	return words;
}

const sizeOf = (words: ReadonlyMap<string, number>): number =>
	[...words.values()].reduce((sum, count) => sum + count, 0);

/** How much of the words two texts share: 1 for all, 0 for none. */
export function likeness(a: NoteText, b: NoteText): number {
	const left = wordsOf(a.text);
	const right = wordsOf(b.text);
	const shared = [...left].reduce(
		(sum, [word, count]) => sum + Math.min(count, right.get(word) ?? 0),
		0,
	);
	return (2 * shared) / Math.max(1, sizeOf(left) + sizeOf(right));
}

/** Whether a note had enough text of its own to be known by it. */
export function hasOwnText({ own }: OldNote): boolean {
	return bytesOf(own) >= LITTLE_TEXT_BYTES;
}

/** Whether `now` has practically the text the note had, and with it what was its own. */
export function isSameNote({ text, own }: OldNote, now: NoteText): boolean {
	const kept = bytesOf(own.filter((piece) => now.prose.includes(piece)));
	if (now.text === text.text) return kept >= LITTLE_TEXT_BYTES;
	const enough = Math.min(MUCH_TEXT_BYTES, bytesOf(own) / 2);
	if (kept < Math.max(SOME_TEXT_BYTES, enough)) return false;
	return likeness(text, now) >= PRACTICALLY_THE_SAME;
}
