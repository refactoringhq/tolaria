import {
	bytesOf,
	hasOwnText,
	isSameNote,
	LITTLE_TEXT_BYTES,
	type NoteText,
	type OldNote,
	partsOf,
	SOME_TEXT_BYTES,
} from "./noteText.ts";

/**
 * Whether what a file has after a commit made with git is the note it had before, edited, or a
 * new note that took its name (ADR 0356). People write much more in one commit than a rename
 * changes, so more may differ here than in a note that is looked for elsewhere. In return
 * nothing else in the commit may look like the place where the old note went.
 *
 * Texts are compared by their joints: three words that follow each other, with the beginning
 * and the end of a sentence as words of their own. So "Today" alone is not in "Today we decided",
 * and moving a sentence changes nothing.
 */
type Joints = ReadonlySet<string>;

/** Words; in scripts without spaces between words each sign, together with the next one. */
const SIGN_OR_WORD =
	/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])(?=([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]?))|[\p{L}\p{N}]+/gu;

function wordsIn(part: string): string[] {
	return [...part.toLowerCase().matchAll(SIGN_OR_WORD)].map(
		([word, sign, next = ""]) => (sign ? sign + next : word),
	);
}

function jointsIn(part: string): string[] {
	const words = ["", ...wordsIn(part), ""];
	return words
		.slice(2)
		.map((last, index) => `${words.slice(index, index + 2).join(" ")} ${last}`);
}

const jointsOf = (parts: readonly string[]): Joints =>
	new Set(parts.flatMap(jointsIn));

/** Those of `wanted` that a text has. */
function found(wanted: Joints, { prose }: NoteText): Joints {
	const joints = partsOf(prose).flatMap(jointsIn);
	return new Set(joints.filter((joint) => wanted.has(joint)));
}

const without = (joints: Joints, others: Joints): Joints =>
	new Set([...joints].filter((joint) => !others.has(joint)));

const isMost = (kept: Joints, all: Joints): boolean =>
	all.size === 0 || kept.size * 2 > all.size;

const isHalf = (kept: Joints, all: Joints): boolean =>
	kept.size * 2 >= all.size;

/** Whether the version is certainly the note, whatever else the commit did. */
export function isCorrected(note: OldNote, now: NoteText): boolean {
	if (now.title !== note.text.title) return false;
	return now.text === note.text.text || isSameNote(note, now);
}

/** Another note of a commit; its text is null when it is too long to be looked at. */
interface OtherNote {
	readonly text: NoteText | null;
}

/** A note and what its file has after a commit. */
export class NoteEdit {
	/** Whether the note had next to no text of its own: a title, what its template says, or no words. */
	readonly isHardlyKnown: boolean;
	private readonly note: OldNote;
	private readonly now: NoteText;
	/** What was the note's own, and what of it is left. */
	private readonly own: Joints;
	private readonly kept: Joints;
	/** All of the old text, and what was not in it. */
	private readonly before: Joints;
	private readonly added: Joints;

	constructor(note: OldNote, now: NoteText) {
		this.note = note;
		this.now = now;
		this.own = jointsOf(note.own);
		this.isHardlyKnown = !hasOwnText(note) || this.own.size === 0;
		this.kept = found(this.own, now);
		this.before = jointsOf(partsOf(note.text.prose));
		this.added = without(jointsOf(partsOf(now.prose)), this.before);
	}

	/** Whether this can be the note, edited: enough is left of what it was known by. */
	isPossible(): boolean {
		return this.isHardlyKnown ? this.isFilledIn() : this.keepsItsOwn();
	}

	/** Whether the note could as well have gone to another one that the commit wrote. */
	mayHaveGoneTo({ text, isNew }: OtherNote & { isNew: boolean }): boolean {
		if (!text) return true;
		if (this.isHardlyKnown)
			return isNew && isHalf(found(this.before, text), this.before);
		const there = found(this.own, text);
		return isHalf(there, this.own) || there.size >= this.kept.size;
	}

	/**
	 * Whether what is new here was in another note before, so that that note may have been given
	 * this name. When the commit took it away, a few of its words are enough for the doubt.
	 */
	mayHaveComeFrom({ text, isGone }: OtherNote & { isGone: boolean }): boolean {
		if (this.added.size === 0) return false;
		if (!text) return true;
		const { size } = found(this.added, text);
		return isGone ? size > 0 : size * 2 >= this.added.size;
	}

	private keepsItsOwn(): boolean {
		return isMost(this.kept, this.own) || this.keepsSentences();
	}

	/** A long note of which some whole sentences are left under its title, or a list cut down. */
	private keepsSentences(): boolean {
		if (this.now.title !== this.note.text.title) return false;
		const parts = new Set(partsOf(this.now.prose));
		const size = bytesOf(this.note.own.filter((piece) => parts.has(piece)));
		const isCutDown = this.kept.size > this.added.size;
		return size >= (isCutDown ? LITTLE_TEXT_BYTES : SOME_TEXT_BYTES);
	}

	/** A note with hardly any text of its own that got some, and lost little of what it had. */
	private isFilledIn(): boolean {
		const { title } = this.note.text;
		if (title !== null && title !== this.now.title) return false;
		return (
			isMost(this.kept, this.own) &&
			isMost(found(this.before, this.now), this.before)
		);
	}
}
