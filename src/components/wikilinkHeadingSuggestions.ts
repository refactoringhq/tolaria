import { Hash } from "@phosphor-icons/react";
import { useCallback } from "react";
import { loadNoteHeadings } from "../hooks/noteHeadingIndex";
import type { VaultEntry } from "../types";
import {
	canonicalWikilinkTargetForEntry,
	resolveEntry,
} from "../utils/wikilink";
import {
	formatHeadingLinkTarget,
	type HeadingText,
	headingLinkKey,
} from "../utils/wikilinkHeadings";
import type { WikilinkSuggestionItem } from "./WikilinkSuggestionMenu";

const HEADING_SUGGESTION_LIMIT = 20;
const WIKILINK_TRIGGER = "[[";

type SuggestionQuery = string;

export interface HeadingSuggestionContext {
	entries: VaultEntry[];
	insertHeadingLink: (target: string) => void;
	sourceEntry?: VaultEntry;
	vaultPath?: string;
}

interface HeadingQuery {
	noteQuery: SuggestionQuery;
	headingQuery: SuggestionQuery;
}

/** Split `Note#Head` (typed after `[[`) into the note part and the heading filter. */
export function parseHeadingQuery(query: SuggestionQuery): HeadingQuery | null {
	const text = query.startsWith(WIKILINK_TRIGGER)
		? query.slice(WIKILINK_TRIGGER.length)
		: query;
	const hashIndex = text.indexOf("#");
	if (hashIndex === -1) return null;
	return {
		noteQuery: text.slice(0, hashIndex).trim(),
		headingQuery: text.slice(hashIndex + 1).trim(),
	};
}

function headingMatchesQuery(heading: HeadingText, headingQuery: string) {
	if (!headingQuery) return true;
	const lowerHeading = heading.toLowerCase();
	return (
		lowerHeading.includes(headingQuery.toLowerCase()) ||
		headingLinkKey(heading).includes(headingLinkKey(headingQuery))
	);
}

function uniqueHeadings(headings: HeadingText[]): HeadingText[] {
	const seen = new Set<string>();
	return headings.filter((heading) => {
		const key = headingLinkKey(heading);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

function linkedNote(
	context: HeadingSuggestionContext,
	noteQuery: SuggestionQuery,
): VaultEntry | undefined {
	if (!noteQuery) return context.sourceEntry;
	return resolveEntry(context.entries, noteQuery, context.sourceEntry);
}

function noteLinkTarget(
	context: HeadingSuggestionContext,
	note: VaultEntry,
	noteQuery: SuggestionQuery,
): string {
	if (!noteQuery) return "";
	return canonicalWikilinkTargetForEntry(
		note,
		context.vaultPath ?? "",
		context.sourceEntry,
	);
}

/** Suggestions for the headings of the note typed before `#`; null when the query has no `#`. */
export async function headingSuggestionItems(
	context: HeadingSuggestionContext,
	query: SuggestionQuery,
): Promise<WikilinkSuggestionItem[] | null> {
	const parsed = parseHeadingQuery(query);
	if (!parsed) return null;
	const note = linkedNote(context, parsed.noteQuery);
	if (!note) return [];

	const headings = await loadNoteHeadings(note);
	const target = noteLinkTarget(context, note, parsed.noteQuery);
	return uniqueHeadings(headings)
		.filter((heading) => headingMatchesQuery(heading, parsed.headingQuery))
		.slice(0, HEADING_SUGGESTION_LIMIT)
		.map((heading) => ({
			title: heading,
			noteType: note.title,
			path: `${note.path}#${headingLinkKey(heading)}`,
			TypeIcon: Hash,
			onItemClick: () =>
				context.insertHeadingLink(formatHeadingLinkTarget(target, heading)),
		}));
}

/** `[[` autocomplete for heading links: `[[Note#` lists the headings of Note. */
export function useHeadingSuggestionItems(context: HeadingSuggestionContext) {
	const { entries, insertHeadingLink, sourceEntry, vaultPath } = context;
	return useCallback(
		(query: SuggestionQuery) =>
			headingSuggestionItems(
				{ entries, insertHeadingLink, sourceEntry, vaultPath },
				query,
			).catch(() => []),
		[entries, insertHeadingLink, sourceEntry, vaultPath],
	);
}
