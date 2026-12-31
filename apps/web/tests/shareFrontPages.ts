import {
	type FrontAnswer,
	json,
	page,
	redirect,
	refusal,
} from "./shareFrontAnswers";
import type { LinkRecord } from "./shareFrontPlans";

/**
 * Who gets the app, and who gets a page of the front instead (TOL-637), kept apart from the
 * routing in shareFront.ts. It follows the table "Pages" in docs/web/hosted-api.md and what the
 * hosted front end lets people with single notes ask of a vault:
 *
 * - `/`: the app for people with a vault. Anyone else logged in goes to what is shared with them.
 * - `/vaults/<id>/`: the app for whoever may open the vault, or the note in the address. The address
 *   a shared note had before leads on to where it is now (TOL-658).
 * - `/links/<token>/`: the app while the link is on, for everyone, with or without an account.
 * - `/links/<token>/about`: whose note it is.
 */

export const LINK_OFF_TITLE = "This link doesn’t work";
export const NO_ACCESS_TITLE = "You can’t open this note";

interface Grant {
	scope: string;
	role: string;
}

/** What somebody was given, with the paths its note had before. */
interface Given extends Grant {
	former?: readonly string[];
}

/** An address below `/links/<token>`. */
export interface LinkAddress {
	token: string;
	/** What is asked of the link: `/`, `/about`, `/v1/…`, or nothing. */
	path: string;
	search: string;
}

export function linkAddressOf(url: string): LinkAddress | null {
	const { pathname, search } = new URL(url, "http://front.invalid");
	const [, root, token, ...rest] = pathname.split("/");
	if (root !== "links" || !token) return null;
	return { token, path: rest.map((part) => `/${part}`).join(""), search };
}

export function asksTheServer({ path }: LinkAddress): boolean {
	return path === "/v1" || path.startsWith("/v1/");
}

function whileOff(address: LinkAddress): FrontAnswer {
	const byScript = asksTheServer(address) || address.path === "/about";
	return byScript ? refusal(404, "link_off") : page(LINK_OFF_TITLE, 404);
}

/** What a link's address gets from the front itself; null when the app or the server answers. */
export function linkAnswer(
	address: LinkAddress,
	link: LinkRecord | null,
	vault: { ownerName: string; readOnly: boolean },
): FrontAnswer | null {
	if (!link) return whileOff(address);
	if (address.path === "")
		return redirect(`/links/${address.token}/${address.search}`);
	if (address.path !== "/about") return null;
	return json(200, {
		path: link.scope,
		title: link.title,
		role: link.role,
		owner: { name: vault.ownerName },
		readOnly: vault.readOnly,
	});
}

function covers(grants: readonly Grant[], note: string | null): boolean {
	return grants.some(({ scope }) => !note || scope === "*" || scope === note);
}

/** What someone logged in, but without a vault of their own, gets instead of the app. */
export function pageWithoutVault(
	url: string,
	given: readonly Given[],
): FrontAnswer | null {
	const { pathname, searchParams } = new URL(url, "http://front.invalid");
	if (pathname === "/")
		return redirect(given.length > 0 ? "/shared" : "/onboarding");
	if (!/^\/vaults\/[^/]+\/$/u.test(pathname)) return null;
	const note = searchParams.get("note");
	if (covers(given, note)) return null;
	const moved = given.find(({ former }) => note && former?.includes(note));
	if (!moved) return page(NO_ACCESS_TITLE, 404);
	searchParams.set("note", moved.scope);
	return redirect(`${pathname}?${searchParams}`);
}

/** A request for the vault's server, as the front sees it. */
export interface VaultRequest {
	method: string;
	/** From `/v1` on. */
	path: string;
}

function isGrantedNote(pathname: string, grants: readonly Grant[]): boolean {
	const [, , , ...note] = pathname.split("/");
	const path = decodeURIComponent(note.join("/"));
	return grants.some(({ scope }) => scope === path);
}

const PICTURE =
	/^GET \/v1\/files\/attachments\/.+\.(?:avif|bmp|gif|jpe?g|png|svg|tiff?|webp)$/iu;

/**
 * Nobody without the whole vault lists it, searches it or changes its order: single notes come
 * with reading, writing, their history and working on them together. Which pictures belong to
 * them only the vault's server knows, so it is asked for each (TOL-659).
 */
export function isWithinReach(
	{ method, path }: VaultRequest,
	grants: readonly Grant[],
): boolean {
	if (grants.some(({ scope }) => scope === "*")) return true;
	const { pathname } = new URL(path, "http://front.invalid");
	const request = `${method} ${pathname}`;
	if (/^GET \/v1\/(?:vault|changes)$/u.test(request)) return true;
	if (request === "POST /v1/collab/tickets") return true;
	if (PICTURE.test(request)) return true;
	const ofOneNote = /^(?:(?:GET|HEAD|PUT) \/v1\/files|GET \/v1\/history)\//u;
	return ofOneNote.test(request) && isGrantedNote(pathname, grants);
}
