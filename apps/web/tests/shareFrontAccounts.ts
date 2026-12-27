import type { OutgoingHttpHeaders } from "node:http";

/**
 * The accounts of the stand-in front end (TOL-634), kept apart from its routing in
 * shareFront.ts. Routes and answers are those of docs/web/hosted-api.md:
 *
 * - `GET /api/account`: who is logged in, their own vault and its plan. It also sets the cookie
 *   `tolaria_account`, which tells the app whose data this browser holds.
 * - `GET /api/vaults/<id>`: a vault's name and owner, for everyone who can open it. `PATCH`
 *   gives it another name, for its owner only. Anyone else is told there is no such vault.
 * - `GET /api/vaults/export/zip`: the owner's vault as a download.
 * - `POST /auth/signout`: ends the session and leads to the log-in page.
 * - `/login`, `/account` and `/billing`: pages of the front, empty but for their title.
 */

export const ACCOUNT_COOKIE = "tolaria_account";
/** What the owner's vault is called until a test renames it. */
export const VAULT_NAME = "Olive’s vault";
export const OWNER_NAME = "Olive Owner";

const DAY_MS = 86_400_000;
const MAX_NAME_LENGTH = 80;
/** The shortest file every zip program opens: an archive without entries. */
const EMPTY_ZIP = Buffer.concat([
	Buffer.from("PK\u0005\u0006", "latin1"),
	Buffer.alloc(18),
]);
const PAGES = new Map([
	["GET /login", "Log in to Tolaria"],
	["GET /account", "Account settings"],
	["GET /billing", "Billing"],
]);

interface Person {
	userId: string;
	email: string;
	github: string;
}

export interface FrontAnswer {
	status: number;
	headers: OutgoingHttpHeaders;
	body?: string | Buffer;
}

/** Whoever sent the request, with what they may open. */
export interface Visitor {
	user: Person | null;
	/** How many notes and vaults are shared with them. */
	shared: number;
	body: () => Promise<Record<string, unknown>>;
}

interface DeskOptions {
	owner: Person;
	vaultId: string;
	/** The cookie that stands for the session. */
	sessionCookie: string;
}

function json(
	status: number,
	body: object,
	headers: OutgoingHttpHeaders = {},
): FrontAnswer {
	return {
		status,
		headers: {
			"content-type": "application/json",
			"cache-control": "no-store",
			...headers,
		},
		body: JSON.stringify(body),
	};
}

function refusal(status: number, code: string): FrontAnswer {
	return json(status, { error: { code, message: code } });
}

function page(title: string): FrontAnswer {
	return {
		status: 200,
		headers: { "content-type": "text/html; charset=utf-8" },
		body: `<!doctype html><title>${title}</title><h1>${title}</h1>`,
	};
}

function cookie(name: string, value: string, attributes = ""): string {
	return `${name}=${value}; Path=/; SameSite=Lax${attributes}`;
}

function vaultNameOf(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const name = value.trim();
	const fits = name.length > 0 && name.length <= MAX_NAME_LENGTH;
	return fits && !/[\r\n]|https?:/u.test(name) ? name : null;
}

export class AccountDesk {
	private readonly options: DeskOptions;
	private vaultName = VAULT_NAME;

	constructor(options: DeskOptions) {
		this.options = options;
	}

	reset(): void {
		this.vaultName = VAULT_NAME;
	}

	/** The answer to `route` ("GET /api/account"), or null when another part of the front has it. */
	async answer(route: string, visitor: Visitor): Promise<FrontAnswer | null> {
		const title = PAGES.get(route);
		if (title) return page(title);
		if (route === "POST /auth/signout") return this.signOut();
		if (!/^[A-Z]+ \/api\/(?:account|vaults\/)/u.test(route)) return null;
		if (!visitor.user) return refusal(401, "unauthorized");
		return this.accountAnswer(route, visitor, visitor.user);
	}

	private async accountAnswer(
		route: string,
		visitor: Visitor,
		user: Person,
	): Promise<FrontAnswer> {
		const vault = `/api/vaults/${this.options.vaultId}`;
		const owns = user.userId === this.options.owner.userId;
		if (route === "GET /api/account")
			return this.account(user, owns, visitor.shared);
		if (route === `GET ${vault}` && (owns || visitor.shared > 0))
			return this.describe();
		if (route === `PATCH ${vault}` && owns)
			return this.rename(await visitor.body());
		if (route === "GET /api/vaults/export/zip" && owns) return this.zip();
		return refusal(404, "not_found");
	}

	private account(
		{ userId, email, github }: Person,
		owns: boolean,
		shared: number,
	): FrontAnswer {
		const name = owns ? OWNER_NAME : null;
		const body = {
			user: { id: userId, name, email, github },
			vault: owns
				? { ...this.vault(), kind: "cloud", historyMonths: 12 }
				: null,
			billing: owns ? this.trial() : null,
			shared,
		};
		return json(200, body, { "set-cookie": cookie(ACCOUNT_COOKIE, userId) });
	}

	private vault() {
		return { id: this.options.vaultId, name: this.vaultName };
	}

	private trial() {
		return {
			status: "trialing",
			plan: "cloud",
			interval: "year",
			seats: 1,
			trialEnd: Date.now() + 10 * DAY_MS,
			readOnly: false,
			endedAt: null,
			deleteAfter: null,
		};
	}

	private describe(): FrontAnswer {
		const owner = { ...this.options.owner, name: OWNER_NAME };
		return json(200, { vault: this.vault(), owner });
	}

	private rename(body: Record<string, unknown>): FrontAnswer {
		const name = vaultNameOf(body.name);
		if (!name) return refusal(400, "invalid_request");
		this.vaultName = name;
		return json(200, { vault: this.vault() });
	}

	private zip(): FrontAnswer {
		const headers = {
			"content-type": "application/zip",
			"content-disposition": 'attachment; filename="tolaria-vault.zip"',
		};
		return { status: 200, headers, body: EMPTY_ZIP };
	}

	private signOut(): FrontAnswer {
		const cookies = [
			cookie(this.options.sessionCookie, "", "; Max-Age=0"),
			cookie(ACCOUNT_COOKIE, "none"),
		];
		return {
			status: 303,
			headers: { location: "/login", "set-cookie": cookies },
		};
	}
}
