/**
 * Hands a heading link (`[[Note#Heading]]`) from navigation to the rich editor.
 * Navigation records which heading to reveal; the editor reveals it once the
 * target note's content is in the editor.
 */

import { notePathsMatch } from "./notePathIdentity";

export interface HeadingRevealRequest {
	path: string;
	heading: string;
}

type HeadingRevealer = (request: HeadingRevealRequest) => void;

const PENDING_REVEAL_TTL_MS = 5000;

let pendingReveal: (HeadingRevealRequest & { requestedAt: number }) | null =
	null;
let appliedEditorPath: string | null = null;
let revealer: HeadingRevealer | null = null;

function pendingRevealExpired(now: number): boolean {
	return (
		pendingReveal !== null &&
		now - pendingReveal.requestedAt > PENDING_REVEAL_TTL_MS
	);
}

function pendingRevealIsForEditorNote(): boolean {
	return (
		pendingReveal !== null &&
		notePathsMatch(appliedEditorPath, pendingReveal.path)
	);
}

function takeReadyReveal(): HeadingRevealRequest | null {
	if (!pendingReveal || !pendingRevealIsForEditorNote()) return null;
	const { path, heading } = pendingReveal;
	pendingReveal = null;
	return { path, heading };
}

function flushPendingReveal() {
	if (pendingRevealExpired(Date.now())) pendingReveal = null;
	if (!revealer) return;
	const request = takeReadyReveal();
	if (request) revealer(request);
}

/** Ask the editor to reveal a heading of a note once that note is in the editor. */
export function requestHeadingReveal(request: HeadingRevealRequest) {
	pendingReveal = { ...request, requestedAt: Date.now() };
	flushPendingReveal();
}

/** Called when the editor finished showing a note's content. */
export function markEditorContentApplied(path: string) {
	appliedEditorPath = path;
	flushPendingReveal();
}

/** The rich editor registers how it reveals a heading. */
export function registerHeadingRevealer(
	nextRevealer: HeadingRevealer,
): () => void {
	revealer = nextRevealer;
	flushPendingReveal();
	return () => {
		if (revealer === nextRevealer) revealer = null;
	};
}

export function resetHeadingRevealStateForTests() {
	pendingReveal = null;
	appliedEditorPath = null;
	revealer = null;
}
