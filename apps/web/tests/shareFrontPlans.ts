import { randomBytes, randomUUID } from "node:crypto";
import { type AboutNote, grantOf, isThere, UNTOLD } from "./shareFrontPlaces";

/**
 * The public links of the stand-in front end (TOL-431, ADR 0327), kept apart from its routing in
 * shareFront.ts. As at the hosted one, a link gives one note to anyone holding its URL, as the
 * access ticket subject `link:<id>`, named "Link visitor" in git. It is neither a member, a guest
 * nor a seat. Its token is an id and a signature with a dot between them.
 */

export const LINK_AUTHOR = {
	name: "Link visitor",
	email: "link-visitor@users.noreply.tolaria.md",
};
export const LINK_ROLES = ["viewer", "editor"] as const;
export type LinkRole = (typeof LINK_ROLES)[number];

/** What the owner chooses for a note's link. */
export interface LinkChoice {
	scope: string;
	title: string;
	role: LinkRole;
}

export interface LinkRecord extends LinkChoice, AboutNote {
	id: string;
	token: string;
	createdAt: number;
}

export function linkGrants(link: LinkRecord) {
	return [grantOf(link)];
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
		const previous = this.open().find((link) => link.scope === choice.scope);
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

	/** Null also while its note is gone: the link then works as little as one that is off. */
	byToken(token: string): LinkRecord | null {
		const id = this.tokens.get(token);
		const link = id === undefined ? null : this.byId(id);
		return link && isThere(link) ? link : null;
	}

	remove(id: string): void {
		const link = this.links.get(id);
		if (link) this.tokens.delete(link.token);
		this.links.delete(id);
	}

	/** All of them, with those of notes that are gone. */
	all(): LinkRecord[] {
		return [...this.links.values()];
	}

	/** The links that are on. */
	open(): LinkRecord[] {
		return this.all().filter(isThere);
	}

	view({ token, ...link }: LinkRecord, { origin, vaultId }: { origin: string; vaultId: string }) {
		const base = `/links/${token}`;
		const url = `${origin}${base}/?${new URLSearchParams({ note: link.scope })}`;
		return { ...link, ...UNTOLD, vaultId, base, url, updatedAt: link.createdAt };
	}
}
