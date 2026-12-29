import { type CoAuthor, CoAuthors, coAuthorTrailers } from "./coAuthors.ts";

/**
 * Who had a part in a commit that this server makes as the vault's owner, and what they may open.
 * A commit that is not the owner's alone says so in its last lines (ADR 0357):
 *
 *     Co-authored-by: ana <ana@example.com>
 *     Tolaria-Access: note
 *
 * `vault` for people who have the whole vault, `note` for those who were given single notes, and
 * `vault, note` when both wrote before the note was saved. Then the images people of the vault
 * put in are listed, too (`Tolaria-Image`), because nobody could tell later whose they were.
 */

/** What somebody may open: the whole vault, or only the notes they were given. */
export type WriterAccess = "vault" | "note";

export interface Writer {
	/** Named in the commit. Left out for the owner, who makes it, and for people nobody knows. */
	readonly author?: CoAuthor;
	readonly access?: WriterAccess;
	/** Images that somebody with the whole vault put into the note. */
	readonly images?: readonly string[];
}

/** Read when the commit is made, so whoever computes the content may still add to it. */
export type CommitWriters = readonly Writer[];

/** Who wrote what a commit changed, as far as the commit itself can tell. */
export interface Authorship {
	/** Only people of the vault, only guests, both of them, or nobody knows. */
	readonly by: WriterAccess | "both" | "unclear";
	/** The images people of the vault put into a note that both changed. */
	readonly images: readonly string[];
}

export interface CommitSignature {
	/** The addresses of who wrote and who made the commit. */
	readonly author: string;
	readonly committer: string;
	/** The whole message, with its first line. */
	readonly message: string;
}

const ACCESS_KEY = "Tolaria-Access";
const IMAGE_KEY = "Tolaria-Image";
const CO_AUTHOR_KEY = "Co-authored-by";
const BOTH = "vault, note";
/** More than anybody puts into a note between two saves. */
const MAX_IMAGES = 100;
/** What the server commits by itself, from changes of whoever. */
const UNSAID = ["Replay ", "Server shutdown", "Conflict copy of "];

/** One rewritten path, or none when it cannot be written that way. */
type Rewritten = (path: string) => string[];

/** The path on one line of its own. */
const encoded: Rewritten = (path) => {
	try {
		return [encodeURI(path)];
	} catch {
		return [];
	}
};

const decoded: Rewritten = (path) => {
	try {
		return [decodeURI(path)];
	} catch {
		return [];
	}
};

function marksOf(writers: CommitWriters, kinds: ReadonlySet<string>): string[] {
	if (kinds.size < 2) return [`${ACCESS_KEY}: ${[...kinds].join()}`];
	const images = new Set(writers.flatMap((writer) => writer.images ?? []));
	const paths = [...images].slice(0, MAX_IMAGES).flatMap(encoded);
	const lines = paths.map((path) => `${IMAGE_KEY}: ${path}`);
	return [`${ACCESS_KEY}: ${BOTH}`, ...lines];
}

/** The last lines of the commit: none when only the owner had a part in it. */
export function writerTrailers(writers: CommitWriters): string {
	const named = writers.flatMap(({ author }) => (author ? [author] : []));
	const kinds = new Set(writers.flatMap(({ access }) => access ?? []));
	const authors = new CoAuthors(named).list();
	const isOwners = authors.length === 0 && !kinds.has("note");
	const marks = isOwners || kinds.size === 0 ? [] : marksOf(writers, kinds);
	return [coAuthorTrailers(authors), ...marks].filter(Boolean).join("\n");
}

type Lines = (key: string) => string[];

/** What the lines `<key>: <value>` of a commit's message say. */
function linesOf({ message }: CommitSignature): Lines {
	const lines = message.split("\n").map((line) => line.trim());
	return (key) => {
		const start = `${key.toLowerCase()}:`;
		return lines
			.filter((line) => line.toLowerCase().startsWith(start))
			.map((line) => line.slice(start.length).trim());
	};
}

const UNCLEAR: Authorship = { by: "unclear", images: [] };
const ONLY_VAULT: Authorship = { by: "vault", images: [] };

/** A commit of this server without a word about access: the owner's, or from before there was one. */
function unmarked(commit: CommitSignature): Authorship {
	const hasGuests = linesOf(commit)(CO_AUTHOR_KEY).length > 0;
	const isUnsaid = UNSAID.some((start) => commit.message.startsWith(start));
	return hasGuests || isUnsaid ? UNCLEAR : ONLY_VAULT;
}

/** A commit of this server that says who had a part in it. */
function marked(commit: CommitSignature): Authorship {
	const lines = linesOf(commit);
	const [access, ...more] = lines(ACCESS_KEY);
	if (more.length > 0) return UNCLEAR;
	if (access === "note") return { by: "note", images: [] };
	if (access !== BOTH) return UNCLEAR;
	return { by: "both", images: lines(IMAGE_KEY).flatMap(decoded) };
}

/**
 * Who wrote a commit, by what it says. Only this server knows about guests, so a commit made
 * elsewhere is the vault's own, unless it took over what the server had written on another one.
 */
export function authorshipOf(
	commit: CommitSignature,
	server: string,
): Authorship {
	const isOurs = commit.author === server || commit.committer === server;
	const said = linesOf(commit)(ACCESS_KEY);
	if (said.length === 0) return isOurs ? unmarked(commit) : ONLY_VAULT;
	if (said.every((access) => access === "vault")) return ONLY_VAULT;
	return isOurs ? marked(commit) : UNCLEAR;
}

/** Everyone who had a part in what is not saved yet, once each, in the order they first did. */
export class Writers {
	private readonly known = new Map<string, Writer>();

	add(writers: CommitWriters): void {
		for (const writer of writers) {
			const address = writer.author?.email.toLowerCase() ?? "";
			const key = `${writer.access ?? ""} ${address}`;
			if (!this.known.has(key)) this.known.set(key, writer);
		}
	}

	/** Everyone so far, forgotten here. */
	take(): Writer[] {
		const taken = [...this.known.values()];
		this.known.clear();
		return taken;
	}
}
