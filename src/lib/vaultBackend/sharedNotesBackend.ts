import { mapProtocolEntryToApp } from "../../../packages/collab-client/src/remoteVaultBackend";
import { ACCESS_VAULT_SCOPE } from "../../../packages/protocol/src/index";
import type { SearchResult, VaultEntry } from "../../types";
import { isRefusedNote } from "../sharing/refusedNotes";
import { reportSharedNotesLoad } from "../sharing/sharedNotesLoad";
import {
	checkVaultAccess,
	getVaultAccess,
	isOwnVault,
	roleOn,
	subscribeVaultAccess,
	type VaultAccessState,
} from "../sharing/vaultAccess";
import type {
	VaultBackend,
	VaultFile,
	VaultFileOps,
	VaultSearchOptions,
	VaultSearchResponse,
} from "./types";

/**
 * Someone else's vault for a person who was given single notes of it (TOL-637). The server lists
 * nothing to them: not the other notes, nor how many there are. So the list is made here, of the
 * notes their access names, and a search looks through these. Someone who was given the whole
 * vault asks the server for everything, like its owner.
 */

type GrantedNotes = string[] | null;

const SNIPPET_LENGTH = 160;
const DEFAULT_LIMIT = 50;

/** What may be opened here, as soon as the server has said so; the question repeats itself. */
function settledAccess(): Promise<VaultAccessState> {
	const known = getVaultAccess();
	if (known.kind !== "checking") return Promise.resolve(known);
	return new Promise((resolve) => {
		const stop = subscribeVaultAccess(() => {
			const access = getVaultAccess();
			if (access.kind === "checking") return;
			stop();
			resolve(access);
		});
		void checkVaultAccess();
	});
}

function notesOf(access: VaultAccessState): GrantedNotes {
	if (isOwnVault(access)) return null;
	if (access.kind !== "shared") return [];
	const { grants } = access.access;
	if (roleOn(grants, ACCESS_VAULT_SCOPE)) return null;
	return [...new Set(grants.map((grant) => grant.scope))];
}

/** The single notes someone was given; null when the whole vault is theirs to read. */
function grantedNotes(): Promise<GrantedNotes> {
	return settledAccess().then(notesOf);
}

interface SharedNotes {
	notes: VaultFile[];
	/** What kept notes back that may well be there. */
	failures: unknown[];
	/** Whether a note was refused: it was renamed, deleted or taken back meanwhile. */
	refused: boolean;
}

/** Leaves out a note that is gone, like one that was just taken back. */
async function readNotes(
	read: VaultFileOps["read"],
	paths: readonly string[],
): Promise<SharedNotes> {
	const answers = await Promise.allSettled(paths.map((path) => read(path)));
	const notes = answers.flatMap((answer) =>
		answer.status === "fulfilled" ? [answer.value] : [],
	);
	const reasons: unknown[] = answers.flatMap((answer) =>
		answer.status === "rejected" ? [answer.reason] : [],
	);
	const failures = reasons.filter((reason) => !isRefusedNote(reason));
	return { notes, failures, refused: failures.length < reasons.length };
}

/** The notes that could be read; when there is none for a failure, that failure. */
function readable({ notes, failures }: SharedNotes): VaultFile[] {
	if (notes.length === 0 && failures.length > 0) throw failures[0];
	return notes;
}

/** Loaded when needed: only people with single notes make their own list. */
const vaultIndex = () => import("../../../packages/vault-index/src/index");

async function entriesOf(notes: readonly VaultFile[]): Promise<VaultEntry[]> {
	const { buildVaultIndex } = await vaultIndex();
	const files = notes.map(({ path, content }) => ({
		relativePath: path,
		content,
		size: new Blob([content]).size,
		createdAt: null,
		modifiedAt: null,
	}));
	return buildVaultIndex(files).map(mapProtocolEntryToApp);
}

function resultFor(
	{ path, content }: VaultFile,
	title: string,
	wanted: string,
): SearchResult | null {
	const has = (text: string) => text.toLowerCase().includes(wanted);
	const line = content.split("\n").find(has);
	const inTitle = has(title);
	if (!inTitle && line === undefined) return null;
	const snippet = (line ?? "").trim().slice(0, SNIPPET_LENGTH);
	return { title, path, snippet, score: inTitle ? 10 : 1, noteType: null };
}

async function searchNotes(
	notes: readonly VaultFile[],
	query: string,
	{ limit = DEFAULT_LIMIT }: VaultSearchOptions,
): Promise<SearchResult[]> {
	const wanted = query.trim().toLowerCase();
	if (!wanted) return [];
	const titles = new Map(
		(await entriesOf(notes)).map((entry) => [entry.path, entry.title]),
	);
	return notes
		.flatMap(
			(note) => resultFor(note, titles.get(note.path) ?? "", wanted) ?? [],
		)
		.sort((a, b) => b.score - a.score)
		.slice(0, limit);
}

export function withSharedNotes(backend: VaultBackend): VaultBackend {
	const { chrome, files } = backend;

	/**
	 * One note. When it is refused, what the person was given has changed since: that is asked
	 * again before the note counts as gone, for it may only have another name now (TOL-658).
	 */
	const read: VaultFileOps["read"] = (path) =>
		files.read(path).catch(async (reason: unknown) => {
			const gone = isRefusedNote(reason);
			reportSharedNotesLoad(gone ? "loaded" : "failed");
			if (gone) await checkVaultAccess();
			throw reason;
		});

	/** The notes someone was given; when one is refused, what they were given is asked again. */
	const readGiven = async (paths: readonly string[]): Promise<SharedNotes> => {
		const shared = await readNotes(files.read, paths);
		if (shared.refused) void checkVaultAccess();
		return shared;
	};

	/** Answers from the notes someone was given, or asks the server when it is the whole vault. */
	const answer = async <T>(
		fromNotes: (paths: string[]) => T | Promise<T>,
		fromServer: () => Promise<T>,
	): Promise<T> => {
		const paths = await grantedNotes();
		return paths ? fromNotes(paths) : fromServer();
	};
	const listNotes = async (paths: string[]) => {
		const shared = await readGiven(paths);
		reportSharedNotesLoad(shared.failures.length > 0 ? "failed" : "loaded");
		return entriesOf(readable(shared));
	};
	const search = async (
		query: string,
		options: VaultSearchOptions = {},
	): Promise<VaultSearchResponse> => {
		const start = Date.now();
		return answer(
			async (paths) => {
				const notes = readable(await readGiven(paths));
				const results = await searchNotes(notes, query, options);
				return { results, elapsedMs: Date.now() - start };
			},
			() => files.search(query, options),
		);
	};

	return {
		...backend,
		files: {
			...files,
			read,
			list: () => answer(listNotes, files.list),
			reload: () => answer(listNotes, files.reload),
			reloadEntry: (path) =>
				answer(
					async () => (await entriesOf([await files.read(path)]))[0],
					() => files.reloadEntry(path),
				),
			search,
		},
		chrome: {
			...chrome,
			listFolders: () => answer(() => [], chrome.listFolders),
			listViews: () => answer(() => [], chrome.listViews),
		},
	};
}
