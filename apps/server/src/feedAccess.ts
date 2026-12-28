import type { Access } from "./access.ts";
import type { LiveAccess } from "./accessRevocations.ts";
import type { PathFilter } from "./changeEmitter.ts";
import { accessNow, type DatedAccess } from "./datedAccess.ts";
import type { NoteTrail } from "./trail/noteTrail.ts";

/**
 * What one listener of the change feed may hear about. It follows the notes of its ticket
 * (ADR 0356): a deleted note is silent, and heard again once it is restored.
 */
export class FeedAccess implements LiveAccess, PathFilter {
	/** Ends the listener's connection. */
	close: () => void = () => {};
	private readonly dated: DatedAccess | undefined;
	private readonly trail: NoteTrail;
	private access: Access;

	constructor(
		{ access, dated }: { access: Access; dated?: DatedAccess },
		trail: NoteTrail,
	) {
		this.access = access;
		this.dated = dated;
		this.trail = trail;
	}

	get isOwner(): boolean {
		return this.access.isOwner;
	}

	canRead(path: string): boolean {
		return this.access.canRead(path);
	}

	allowedBy(remaining: Access): boolean {
		return this.access.coveredBy(remaining);
	}

	async follow(): Promise<void> {
		if (this.dated) this.access = await accessNow(this.dated.sent, this.trail);
	}
}
