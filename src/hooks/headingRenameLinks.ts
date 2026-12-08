/**
 * Heading renames: when a save changes one heading's text in place, links to
 * that heading in other notes (`[[Note#Old]]`) are rewritten to the new text.
 */

import { useEffect, useRef } from "react";
import type { VaultEntry } from "../types";
import { notePathsMatch } from "../utils/notePathIdentity";
import { resolveEntry } from "../utils/wikilink";
import {
	detectHeadingRename,
	extractMarkdownHeadings,
	type HeadingRename,
	headingLinkKey,
	rewriteHeadingLinks,
	splitWikilinkHeading,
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
	readNote: (path: NotePath) => Promise<NoteMarkdown>;
	writeNote: (path: NotePath, content: NoteMarkdown) => Promise<void>;
	onNoteRewritten: (entry: VaultEntry, content: NoteMarkdown) => void;
}

type HeadingRenameListener = (rename: NoteHeadingRename) => void;

const listeners = new Set<HeadingRenameListener>();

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

/** Called after a note save; announces a heading rename when there is one. */
export function notifyNoteContentSaved(saved: SavedNoteContent) {
	const rename = headingRenameFromSave(saved);
	if (!rename) return;
	for (const listener of listeners) listener(rename);
}

export function subscribeHeadingRenames(listener: HeadingRenameListener) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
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
		const { noteTarget, heading } = splitWikilinkHeading(link);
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
	const content = await vault.readNote(entry.path);
	const next = rewriteHeadingLinks({
		content,
		from: rename.from,
		to: rename.to,
		isTargetNote: linkPointsToRenamedNote(vault, entry, rename),
	});
	if (next === content) return false;
	await vault.writeNote(entry.path, next);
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

/** Keep links to renamed headings working while this hook is mounted. */
export function useHeadingRenameLinkUpdates(vault: HeadingRenameVault) {
	const vaultRef = useRef(vault);
	useEffect(() => {
		vaultRef.current = vault;
	}, [vault]);
	useEffect(() => {
		let queue: Promise<unknown> = Promise.resolve();
		return subscribeHeadingRenames((rename) => {
			queue = queue.then(() => applyHeadingRename(vaultRef.current, rename));
		});
	}, []);
}
