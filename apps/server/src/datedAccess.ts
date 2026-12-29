import type { ServerResponse } from "node:http";
import {
	ACCESS_MOVED_HEADER,
	type DatedGrant,
	type HeldGrant,
} from "../../../packages/protocol/src/index.ts";
import type { Access } from "./access.ts";
import type { VaultPath } from "./paths.ts";
import type { NoteTrail } from "./trail/noteTrail.ts";

/**
 * Access that says in which commit each note was where it says (protocol 1.14, ADR 0356). It
 * follows the note: to its new path after a rename, to nothing while the note is deleted, and
 * never to another note that took its place.
 */

/** Whether a grant of this access follows its note, instead of covering a path as it stands. */
export function isDated({ grants }: Access): boolean {
	return grants.some(({ at }) => at !== undefined);
}

async function grantNow(
	{ at, ...grant }: DatedGrant,
	trail: NoteTrail,
): Promise<HeldGrant[]> {
	if (at === undefined) return [grant];
	const { scope } = grant;
	const place = await trail.place({ path: scope as VaultPath, commit: at });
	if (!place || place.gone) return [];
	if (place.path === scope) return [grant];
	return [{ ...grant, scope: place.path, was: scope }];
}

/** What the access covers in the vault as it is now. */
export async function accessNow(
	access: Access,
	trail: NoteTrail,
): Promise<Access> {
	const grants: HeldGrant[] = [];
	for (const grant of access.grants)
		grants.push(...(await grantNow(grant, trail)));
	return access.holding(grants);
}

/** Whether a note this access names is somewhere else now, or gone. */
export function hasMoved(sent: Access, now: Access): boolean {
	return (
		sent.grants.length !== now.grants.length ||
		sent.grants.some(
			({ scope }, index) => scope !== now.grants.at(index)?.scope,
		)
	);
}

/** The access of one request or connection whose notes may move while it is served. */
export class DatedAccess {
	/** What the ticket says, for whatever has to follow the notes on its own later. */
	readonly sent: Access;
	private readonly trail: NoteTrail;
	private readonly moved: () => void;

	/** Calls `moved` whenever a note turns out not to be where the ticket says any more. */
	constructor(
		sent: Access,
		{ trail, moved }: { trail: NoteTrail; moved: () => void },
	) {
		this.sent = sent;
		this.trail = trail;
		this.moved = moved;
	}

	async now(): Promise<Access> {
		const now = await accessNow(this.sent, this.trail);
		if (hasMoved(this.sent, now)) this.moved();
		return now;
	}
}

/** What a request is allowed, and where its answer goes. */
export interface AccessRequest {
	readonly access: Access;
	readonly response?: ServerResponse;
}

/** The access of a request. Whoever minted its ticket is told when a note is not where that says. */
export function accessOf(
	{ access, response }: AccessRequest,
	trail: NoteTrail,
): DatedAccess {
	const moved = () => {
		if (response && !response.headersSent)
			response.setHeader(ACCESS_MOVED_HEADER, "1");
	};
	return new DatedAccess(access, { trail, moved });
}
