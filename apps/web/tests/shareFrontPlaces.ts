import { once } from "node:events";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { text } from "node:stream/consumers";

/**
 * Where the shared notes of the stand-in front end are (TOL-658), kept apart from its routing in
 * shareFront.ts. As at the hosted one, what is shared is the note and not its path: every record
 * keeps the commit in which its note was there, tickets and revocations carry it, and the front
 * asks the vault's server where the note is now (`POST /v1/access/places`). A note that is gone
 * opens for nobody and is in no list. Once it is restored, everything it was shared with is back.
 */

/** How a share, a link or an invitation names its note. */
export interface AboutNote {
	/** Its path, or `*` for the whole vault. */
	scope: string;
	title: string;
	/** The commit in which the note is there. Missing until the server has been asked. */
	at?: string;
	/** Set while the note is gone. */
	goneBy?: string;
	/** Its earlier paths: an address that somebody still has leads on from there. */
	former?: string[];
}

/** What the server says about one note. Without `at` it doesn't know the note. */
interface Place {
	path: string;
	at?: string;
	goneBy?: string;
	title?: string;
}

/** Instead of a commit, for a note the vault never had or doesn't know any more. */
const UNKNOWN = "unknown";
/** What the front keeps for itself, for everything it tells about a record. */
export const UNTOLD = { at: undefined, goneBy: undefined, former: undefined };

export function isThere({ goneBy }: AboutNote): boolean {
	return goneBy === undefined;
}

/** The server hasn't been asked about it yet. */
export function isNew({ scope, at, goneBy }: AboutNote): boolean {
	return scope !== "*" && at === undefined && goneBy === undefined;
}

/** What a ticket carries about one of them. The start of the record's id says which one it is. */
export interface NoteGrant<Role extends string = string> {
	scope: string;
	role: Role;
	at?: string;
	id?: string;
}

export function grantOf<Role extends string>({
	id,
	scope,
	role,
	at,
}: AboutNote & { id: string; role: Role }): NoteGrant<Role> {
	if (scope === "*") return { scope, role };
	return { scope, role, at, id: id.slice(0, 8) };
}

/** What a record says once the server has answered. */
function settled(record: AboutNote, place: Place | undefined): AboutNote {
	const { scope, title, former = [] } = record;
	if (!place?.at) return { ...record, goneBy: UNKNOWN };
	return {
		...record,
		scope: place.path,
		title: place.title ?? title,
		at: place.at,
		goneBy: place.goneBy,
		former: place.path === scope ? former : [...former, scope],
	};
}

interface ServerOptions {
	host: string;
	port: number;
	/** The server's own token: only its holder may ask about shares. */
	token: string;
}

/** The vault's server, for what the front asks it by itself. */
export class VaultServer {
	private readonly options: ServerOptions;

	constructor(options: ServerOptions) {
		this.options = options;
	}

	async post(path: string, body: object): Promise<string> {
		const { token, ...address } = this.options;
		const headers = {
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
		};
		const call = httpRequest({ ...address, method: "POST", path, headers });
		call.end(JSON.stringify(body));
		const [answer] = (await once(call, "response")) as [IncomingMessage];
		return text(answer);
	}

	/** Finds out where the notes of all these records are now, and writes it into them. */
	async follow(records: readonly AboutNote[]): Promise<void> {
		const about = records.filter(
			({ scope, goneBy }) => scope !== "*" && goneBy !== UNKNOWN,
		);
		if (about.length === 0) return;
		const notes = about.map(({ scope, at, goneBy }) => ({
			path: scope,
			at,
			goneBy,
		}));
		const answer = await this.post("/v1/access/places", { notes });
		const places = (JSON.parse(answer) as { notes: Place[] }).notes;
		for (const [index, record] of about.entries())
			Object.assign(record, settled(record, places.at(index)));
	}

	/** Whether there is a note at this path to share. */
	async has(path: string): Promise<boolean> {
		const record: AboutNote = { scope: path, title: "" };
		await this.follow([record]);
		return isThere(record);
	}
}
