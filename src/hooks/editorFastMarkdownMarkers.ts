export type MarkerStyle = "bold" | "italic" | "strike";

/**
 * Whether the text around a marker lets it start (or end) formatting: `standard` where the Markdown standard
 * does, `loose` where only long notes do. People do write `**Note: **text`, and `**「注意」**です` in languages
 * that put no spaces between words.
 */
type MarkerFit = "loose" | "none" | "standard";

type Neighbor = "punctuation" | "space" | "word";

/** A run of `*`, `_` or `~`: formatting where it pairs with another run, plain text where it doesn't. */
export interface MarkerRun {
	readonly character: string;
	/** How many styles end here. */
	closed: number;
	readonly closing: MarkerFit;
	readonly length: number;
	/** The styles that start here, outermost first. */
	readonly opened: MarkerStyle[];
	readonly opening: MarkerFit;
	/** How many of its characters no pair uses, so they show as text. */
	unused: number;
}

/** How many open runs to look back at. Without a limit, a huge paragraph full of unclosed markers takes seconds to read. */
const MAX_LOOK_BACK = 100;
const MARKER_RUN_RE = /\*+|_+|~+/y;
/** Also matches the last character of ❤️, 1️⃣ and 🏴󠁧󠁢󠁥󠁮󠁧󠁿, and the characters that enclose our own placeholders. */
const PUNCTUATION_RE = /[\p{P}\p{S}\uE000\uE001]|\uFE0F|\u20E3|\u{E007F}/u;
/** These also end formatting after a space, as in `**Note: **text`. */
const ENDS_AFTER_SPACE_RE = /^(?:\*\*|~~)/;

function neighborFor(character = ""): Neighbor {
	if (!character.trim()) return "space";
	return PUNCTUATION_RE.test(character) ? "punctuation" : "word";
}

/** `inner` is the marker's neighbor inside the formatting, `outer` the one outside it. */
function markerFit(
	marker: string,
	inner: Neighbor,
	outer: Neighbor,
): MarkerFit {
	if (inner === "space") return "none";
	if (outer !== "word") return "standard";
	// An underscore inside a word is part of the word, as in `my_file_name`.
	if (marker.startsWith("_")) return "none";
	return inner === "punctuation" ? "loose" : "standard";
}

function closingFit(
	marker: string,
	inner: Neighbor,
	outer: Neighbor,
): MarkerFit {
	const endsAfterSpace = inner === "space" && ENDS_AFTER_SPACE_RE.test(marker);
	return endsAfterSpace ? "loose" : markerFit(marker, inner, outer);
}

/** Strikethrough takes two tildes. Four can end one and start the next, as in `~~Buy~~~~**milk**~~`. */
function canFormat(marker: string): boolean {
	return !marker.startsWith("~") || marker.length === 2 || marker.length === 4;
}

export function readMarkerRunAt(text: string, index: number): MarkerRun | null {
	MARKER_RUN_RE.lastIndex = index;
	const marker = MARKER_RUN_RE.exec(text)?.[0];
	if (!marker) return null;

	// An emoji takes two places in the text, so look at both before taking the nearest character.
	const end = index + marker.length;
	const before = neighborFor(
		[...text.slice(Math.max(0, index - 2), index)].at(-1),
	);
	const after = neighborFor([...text.slice(end, end + 2)].at(0));
	const formats = canFormat(marker);
	return {
		character: marker.charAt(0),
		closed: 0,
		closing: formats ? closingFit(marker, before, after) : "none",
		length: marker.length,
		opened: [],
		opening: formats ? markerFit(marker, after, before) : "none",
		unused: marker.length,
	};
}

/** The standard's "multiple of 3" rule: in `**a*b*c**`, it stops the single stars from ending the double ones. */
function isMismatched(opener: MarkerRun, closer: MarkerRun): boolean {
	const worksBothWays =
		opener.closing === "standard" || closer.opening === "standard";
	return (
		worksBothWays &&
		closer.unused % 3 !== 0 &&
		(opener.unused + closer.unused) % 3 === 0
	);
}

function canPair(opener: MarkerRun, closer: MarkerRun): boolean {
	if (opener.character !== closer.character) return false;
	return closer.character === "~" || !isMismatched(opener, closer);
}

function canOpen(run: MarkerRun): boolean {
	if (run.opening === "none") return false;
	return run.character === "~" ? run.unused === 2 : run.unused > 0;
}

function pairStyle(character: string, length: number): MarkerStyle {
	if (character === "~") return "strike";
	return length === 2 ? "bold" : "italic";
}

function pairRuns(opener: MarkerRun, closer: MarkerRun): void {
	const length = Math.min(2, opener.unused, closer.unused);
	opener.opened.unshift(pairStyle(opener.character, length));
	opener.unused -= length;
	closer.closed += 1;
	closer.unused -= length;
}

/** Pairs a closing run with the nearest open ones. The open runs between the two stay plain text. */
function closeOpenRuns(open: MarkerRun[], closer: MarkerRun): void {
	while (closer.unused > 0) {
		const opener = open
			.slice(-MAX_LOOK_BACK)
			.reverse()
			.find((run) => canPair(run, closer));
		if (!opener) return;
		pairRuns(opener, closer);
		open.length = open.lastIndexOf(opener) + 1;
		if (opener.unused === 0) open.pop();
	}
}

/** Finds the runs that belong together, the way the standard does: each closing run looks back for an open one. */
export function pairMarkerRuns(runs: readonly MarkerRun[]): void {
	const open: MarkerRun[] = [];
	for (const run of runs) {
		if (run.closing !== "none") closeOpenRuns(open, run);
		if (canOpen(run)) open.push(run);
	}
}
