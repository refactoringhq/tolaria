import type { HeldGrant } from "../../../packages/protocol/src/index";

/**
 * Notes that moved while a page shows them to somebody they were given to (TOL-658). Every share
 * has an id that stays when its note is renamed (protocol 1.14), so two answers of the server
 * tell where a note went. A server that names no ids leaves it open, as before.
 */

/** By the path a note had: where it is now, or null when it is gone and another one is there. */
export type SharedMoves = ReadonlyMap<string, string | null>;

type Grants = readonly HeldGrant[];

function placeOf(grants: Grants, id: string): string | null {
	return grants.find((grant) => grant.id === id)?.scope ?? null;
}

/** The grant on `scope` belongs to a note that was somewhere else before. */
function isTakenByAnother(
	scope: string,
	before: Grants,
	after: Grants,
): boolean {
	return after.some(
		({ scope: place, id }) =>
			place === scope && id !== undefined && placeOf(before, id) !== null,
	);
}

export function movesBetween(before: Grants, after: Grants): SharedMoves {
	const moves = new Map<string, string | null>();
	for (const { scope, id } of before) {
		const place = id === undefined ? scope : placeOf(after, id);
		if (place === scope) continue;
		if (place !== null || isTakenByAnother(scope, before, after))
			moves.set(scope, place);
	}
	return moves;
}

let given: Grants = [];
/** By every path that this page has heard of: the id of the note that had it last. */
const known = new Map<string, string>();
const listeners = new Set<(moves: SharedMoves) => void>();

function keep(grants: Grants): void {
	given = grants;
	for (const { id, was } of grants) if (id && was) known.set(was, id);
	for (const { id, scope } of grants) if (id) known.set(scope, id);
}

/** Where the note is that this person was given at `path`, now or before; null when it isn't known. */
export function placeNow(path: string): string | null {
	const id = known.get(path);
	return id === undefined ? null : placeOf(given, id);
}

/** Called with every new answer; whoever shows one of the notes hears where it went. */
export function followGivenNotes(grants: Grants): void {
	const moves = movesBetween(given, grants);
	keep(grants);
	if (moves.size === 0) return;
	for (const listener of listeners) listener(moves);
}

export function subscribeSharedMoves(
	listener: (moves: SharedMoves) => void,
): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Tests only. */
export function resetSharedMovesForTests(grants: Grants = []): void {
	known.clear();
	keep(grants);
	listeners.clear();
}
