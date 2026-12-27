import { randomBytes, randomUUID } from "node:crypto";

/**
 * The seats, guests and public links of the stand-in front end (TOL-431, ADR 0327), kept
 * apart from its routing in shareFront.ts. The hosted front end keeps the same records:
 *
 * - Full vault access always takes a paid seat: a new member is refused with `seat_required`
 *   unless the owner confirmed it (`addSeat`), which adds one.
 * - Everyone else shared with is a free named guest, at most five per paid seat; a new guest
 *   above that is refused with `guest_limit`.
 * - A public link gives one note to anyone holding its URL, as the access ticket subject
 *   `link:<id>`, named "Link visitor" in git. It is neither a member, a guest nor a seat. Its
 *   token is an id and a signature with a dot between them.
 */

export const GUESTS_PER_SEAT = 5;
export const LINK_AUTHOR = {
	name: "Link visitor",
	email: "link-visitor@users.noreply.tolaria.md",
};
export const LINK_ROLES = ["viewer", "editor"] as const;
export type LinkRole = (typeof LINK_ROLES)[number];

export interface ShareEntry {
	scope: string;
	granteeUserId: string;
}

export interface Admission {
	shares: readonly ShareEntry[];
	granteeUserId: string;
	scope: string;
	addSeat: boolean;
}

/** What the owner chooses for a note's link. */
export interface LinkChoice {
	scope: string;
	title: string;
	role: LinkRole;
}

export interface LinkRecord extends LinkChoice {
	id: string;
	token: string;
	createdAt: number;
}

function memberIds(shares: readonly ShareEntry[]): Set<string> {
	return new Set(
		shares.filter((share) => share.scope === "*").map((share) => share.granteeUserId),
	);
}

function guestIds(shares: readonly ShareEntry[]): Set<string> {
	const members = memberIds(shares);
	return new Set(
		shares.map((share) => share.granteeUserId).filter((id) => !members.has(id)),
	);
}

/** The owner's paid seats: one for the owner, one more per confirmed member. */
export class SeatPlan {
	paidSeats = 1;

	summary(shares: readonly ShareEntry[]) {
		return {
			paidSeats: this.paidSeats,
			guestsPerSeat: GUESTS_PER_SEAT,
			guests: guestIds(shares).size,
		};
	}

	/** Why the share may not be made, or null; a confirmed new member adds a seat. */
	admit({ shares, granteeUserId, scope, addSeat }: Admission): string | null {
		if (scope === "*") return this.admitMember(shares, granteeUserId, addSeat);
		const known = shares.some((share) => share.granteeUserId === granteeUserId);
		const full = guestIds(shares).size >= this.paidSeats * GUESTS_PER_SEAT;
		return !known && full ? "guest_limit" : null;
	}

	private admitMember(
		shares: readonly ShareEntry[],
		granteeUserId: string,
		addSeat: boolean,
	): string | null {
		if (memberIds(shares).has(granteeUserId)) return null;
		if (!addSeat) return "seat_required";
		this.paidSeats += 1;
		return null;
	}
}

export function linkGrants({ scope, role }: LinkRecord) {
	return [{ scope, role }];
}

export function linkSubject(link: LinkRecord): string {
	return `link:${link.id}`;
}

export function isLinkRole(value: unknown): value is LinkRole {
	return LINK_ROLES.includes(value as LinkRole);
}

function linkToken(): string {
	return [16, 32].map((size) => randomBytes(size).toString("base64url")).join(".");
}

/** One link per note: setting it again changes its role, never its URL. */
export class LinkBook {
	private readonly links = new Map<string, LinkRecord>();
	/** Link ids by token: a lookup, never a comparison of secrets. */
	private readonly tokens = new Map<string, string>();

	set(choice: LinkChoice): LinkRecord {
		const previous = [...this.links.values()].find((link) => link.scope === choice.scope);
		const link = previous
			? { ...previous, ...choice }
			: { ...choice, id: `l_${randomUUID().slice(0, 8)}`, token: linkToken(), createdAt: Date.now() };
		this.links.set(link.id, link);
		this.tokens.set(link.token, link.id);
		return link;
	}

	byId(id: string): LinkRecord | null {
		return this.links.get(id) ?? null;
	}

	byToken(token: string): LinkRecord | null {
		const id = this.tokens.get(token);
		return id === undefined ? null : this.byId(id);
	}

	remove(id: string): void {
		const link = this.links.get(id);
		if (link) this.tokens.delete(link.token);
		this.links.delete(id);
	}

	all(): LinkRecord[] {
		return [...this.links.values()];
	}

	view({ token, ...link }: LinkRecord, { origin, vaultId }: { origin: string; vaultId: string }) {
		const base = `/links/${token}`;
		const url = `${origin}${base}/?${new URLSearchParams({ note: link.scope })}`;
		return { ...link, vaultId, base, url, updatedAt: link.createdAt };
	}
}
