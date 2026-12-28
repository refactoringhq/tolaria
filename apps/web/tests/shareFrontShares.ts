import { randomUUID } from "node:crypto";
import type { Holder, Offer } from "./shareFrontInvitations";
import { type AboutNote, grantOf, isThere } from "./shareFrontPlaces";

/**
 * What the owner of the stand-in front end's vault has given to people (TOL-237), kept apart from
 * its routing in shareFront.ts. A share whose note is gone stays in the book, because it counts
 * again when the note is restored. Until then nobody has it, as if it weren't there.
 */

export interface ShareRecord extends Offer, AboutNote {
	id: string;
	granteeUserId: string;
}

export class ShareBook {
	private readonly shares = new Map<string, ShareRecord>();

	/** All of them, with those of notes that are gone. */
	all(): ShareRecord[] {
		return [...this.shares.values()];
	}

	/** What is shared at the moment. */
	open(): ShareRecord[] {
		return this.all().filter(isThere);
	}

	of(userId: string): ShareRecord[] {
		return this.open().filter(({ granteeUserId }) => granteeUserId === userId);
	}

	grantsOf(userId: string) {
		return this.of(userId).map((share) => grantOf(share));
	}

	holders(): Holder[] {
		return this.open().map(({ granteeUserId, scope }) => ({
			person: granteeUserId,
			scope,
		}));
	}

	byId(id: string): ShareRecord | null {
		return this.shares.get(id) ?? null;
	}

	/** Shares a scope with somebody; the same scope again changes the role. */
	give(
		granteeUserId: string,
		{ scope, title, role }: Offer,
	): { share: ShareRecord; previous?: ShareRecord } {
		const previous = this.of(granteeUserId).find(
			(share) => share.scope === scope,
		);
		const given = { scope, title, role, granteeUserId };
		const share = { id: randomUUID(), ...previous, ...given };
		this.shares.set(share.id, share);
		return { share, previous };
	}

	remove(id: string): void {
		this.shares.delete(id);
	}
}
