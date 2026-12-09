/**
 * Heading renames: when the user leaves a note whose saves changed one
 * heading's text in place, links to that heading in other notes
 * (`[[Note#Old]]`) are rewritten to the new text. Autosaves of a partly typed
 * heading only record the latest content; the rename is compared against the
 * content from before the first of those saves, once the edit has settled.
 */

import { useEffect, useRef } from "react";
import type { VaultEntry } from "../types";
import { notePathsMatch } from "../utils/notePathIdentity";
import { resolveEntry, wikilinkHeadingParts } from "../utils/wikilink";
import {
	detectHeadingRename,
	extractMarkdownHeadings,
	type HeadingRename,
	headingLinkKey,
	rewriteHeadingLinks,
} from "../utils/wikilinkHeadings";
import { extractOutgoingLinks } from "../utils/wikilinks";

type NotePath = string;
type NoteMarkdown = string;

export interface NoteHeadingRename extends HeadingRename {
	path: NotePath;
}

export interface SavedNoteContent {
	path: NotePath;
	previousContent: NoteMarkdown | null | undefined;
	content: NoteMarkdown;
}

export interface HeadingRenameVault {
	entries: VaultEntry[];
	/** Saves pending editor edits of a note before it is read and rewritten. */
	prepareNote?: (entry: VaultEntry) => Promise<void>;
	readNote: (entry: VaultEntry) => Promise<NoteMarkdown>;
	writeNote: (entry: VaultEntry, content: NoteMarkdown) => Promise<void>;
	onNoteRewritten: (entry: VaultEntry, content: NoteMarkdown) => void;
}

type NoteSaveListener = (path: NotePath) => void;

/** Content of each edited note from before its first unsettled save. */
const settledContentByPath = new Map<NotePath, NoteMarkdown>();
/** Latest saved content of each edited note. */
const savedContentByPath = new Map<NotePath, NoteMarkdown>();
const saveListeners = new Set<NoteSaveListener>();

/** The heading rename a save made, if exactly one heading changed in place. */
export function headingRenameFromSave({
	path,
	previousContent,
	content,
}: SavedNoteContent): NoteHeadingRename | null {
	if (typeof previousContent !== "string" || previousContent === content)
		return null;
	const rename = detectHeadingRename(
		extractMarkdownHeadings(previousContent),
		extractMarkdownHeadings(content),
	);
	return rename ? { ...rename, path } : null;
}

/** Called after a note save; remembers the content without acting on it yet. */
export function notifyNoteContentSaved({
	path,
	previousContent,
	content,
}: SavedNoteContent) {
	if (!settledContentByPath.has(path) && typeof previousContent === "string")
		settledContentByPath.set(path, previousContent);
	savedContentByPath.set(path, content);
	for (const listener of saveListeners) listener(path);
}

export function subscribeNoteSaves(listener: NoteSaveListener) {
	saveListeners.add(listener);
	return () => {
		saveListeners.delete(listener);
	};
}

/** The heading rename made by the saves since the note was last settled. */
export function takeSettledHeadingRename(
	path: NotePath,
): NoteHeadingRename | null {
	const previousContent = settledContentByPath.get(path);
	const content = savedContentByPath.get(path);
	settledContentByPath.delete(path);
	savedContentByPath.delete(path);
	if (content === undefined) return null;
	return headingRenameFromSave({ path, previousContent, content });
}

export function resetHeadingRenameStateForTests() {
	settledContentByPath.clear();
	savedContentByPath.clear();
	saveListeners.clear();
}

function linkPointsToRenamedNote(
	vault: HeadingRenameVault,
	linkingEntry: VaultEntry,
	rename: NoteHeadingRename,
) {
	return (noteTarget: string) =>
		Boolean(noteTarget) &&
		notePathsMatch(
			resolveEntry(vault.entries, noteTarget, linkingEntry)?.path,
			rename.path,
		);
}

function linksToRenamedHeading(
	vault: HeadingRenameVault,
	entry: VaultEntry,
	rename: NoteHeadingRename,
): boolean {
	const fromKey = headingLinkKey(rename.from);
	const isTargetNote = linkPointsToRenamedNote(vault, entry, rename);
	return entry.outgoingLinks.some((link) => {
		const { noteTarget, heading } = wikilinkHeadingParts(
			vault.entries,
			link,
			entry,
		);
		return (
			heading !== null &&
			headingLinkKey(heading) === fromKey &&
			isTargetNote(noteTarget)
		);
	});
}

async function rewriteLinkingNote(
	vault: HeadingRenameVault,
	entry: VaultEntry,
	rename: NoteHeadingRename,
): Promise<boolean> {
	await vault.prepareNote?.(entry);
	const content = await vault.readNote(entry);
	const next = rewriteHeadingLinks({
		content,
		from: rename.from,
		to: rename.to,
		isTargetNote: linkPointsToRenamedNote(vault, entry, rename),
		splitTarget: (target) => wikilinkHeadingParts(vault.entries, target, entry),
	});
	if (next === content) return false;
	await vault.writeNote(entry, next);
	vault.onNoteRewritten(entry, next);
	return true;
}

/** Rewrite links to a renamed heading in every other note; returns how many notes changed. */
export async function applyHeadingRename(
	vault: HeadingRenameVault,
	rename: NoteHeadingRename,
): Promise<number> {
	const linking = vault.entries.filter(
		(entry) =>
			!notePathsMatch(entry.path, rename.path) &&
			linksToRenamedHeading(vault, entry, rename),
	);
	let updated = 0;
	for (const entry of linking) {
		try {
			if (await rewriteLinkingNote(vault, entry, rename)) updated += 1;
		} catch (error) {
			console.warn(`Failed to update heading links in ${entry.path}:`, error);
		}
	}
	return updated;
}

export function outgoingLinksPatch(content: NoteMarkdown) {
	return { outgoingLinks: extractOutgoingLinks(content) };
}

function useLatestRef<T>(value: T) {
	const ref = useRef(value);
	useEffect(() => {
		ref.current = value;
	}, [value]);
	return ref;
}

/**
 * Keep links to renamed headings working while this hook is mounted: a note's
 * heading rename is applied when the user leaves the note, or when a late save
 * of a note that is no longer active lands.
 */
export function useHeadingRenameLinkUpdates(
	vault: HeadingRenameVault,
	activePath: NotePath | null,
) {
	const vaultRef = useLatestRef(vault);
	const activePathRef = useLatestRef(activePath);
	const queueRef = useRef<Promise<unknown>>(Promise.resolve());
	const settleRef = useRef((path: NotePath) => {
		const rename = takeSettledHeadingRename(path);
		if (!rename) return;
		queueRef.current = queueRef.current.then(() =>
			applyHeadingRename(vaultRef.current, rename),
		);
	});
	useEffect(
		() =>
			subscribeNoteSaves((path) => {
				if (!notePathsMatch(path, activePathRef.current))
					settleRef.current(path);
			}),
		[activePathRef],
	);
	useEffect(() => {
		const settle = settleRef.current;
		if (!activePath) return undefined;
		return () => settle(activePath);
	}, [activePath]);
}
