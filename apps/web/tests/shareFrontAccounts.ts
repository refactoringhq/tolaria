import type { OutgoingHttpHeaders } from "node:http";
import { type FrontAnswer, json, page, refusal } from "./shareFrontAnswers";
import type { SubscriptionDesk } from "./shareFrontSubscription";

/**
 * The accounts of the stand-in front end (TOL-634), kept apart from its routing in
 * shareFront.ts. Routes and answers are those of docs/web/hosted-api.md:
 *
 * - `GET /api/account`: who is logged in, their own vault and its plan. It also sets the cookie
 *   `tolaria_account`, which tells the app whose data this browser holds.
 * - `GET /api/vaults/<id>`: a vault's name and owner, what the person asking may do in it and
 *   whether it can only be read, for everyone who can open it. `PATCH` gives it another name, for
 *   its owner only. Anyone else is told there is no such vault.
 * - `GET /api/vaults/export/zip`: the owner's vault as a download.
 * - `POST /auth/signout`: ends the session and leads to the log-in page.
 * - `POST /account/vault/delete`: takes the owner's vault away, and leads back to the account page
 *   (TOL-676).
 * - `/signup`, `/account`, `/billing` and `/onboarding`: pages of the front, empty but for their
 *   title and, on the account page, the buttons that log out and delete the vault. `/login` is in
 *   shareFrontSessions.ts.
 */

export const ACCOUNT_COOKIE = "tolaria_account";
/** What the owner's vault is called until a test renames it. */
export const VAULT_NAME = "Olive’s vault";
export const OWNER_NAME = "Olive Owner";

/** For how long deleted notes can be restored until a test says otherwise (TOL-642). */
const HISTORY_MONTHS = 12;
const MAX_NAME_LENGTH = 80;
/** The shortest file every zip program opens: an archive without entries. */
const EMPTY_ZIP = Buffer.concat([
	Buffer.from("PK\u0005\u0006", "latin1"),
	Buffer.alloc(18),
]);
const DELETED = "/account?vault=deleted";
/** As the hosted front's page does it: the next vault then opens like in a new browser. */
const FORGET_VAULT = `
if (location.pathname + location.search === "${DELETED}")
	for (const key of ["tolaria:device-owner", "tolaria:hosted-account"]) localStorage.removeItem(key);
`;
const ACCOUNT_PAGE = `
<form method="post" action="/auth/signout"><button>Log out</button></form>
<form method="post" action="/account/vault/delete"><button>Delete vault</button></form>
<script>${FORGET_VAULT}</script>
`;
const PAGES = new Map([
	["GET /signup", page("Create your account")],
	["GET /account", page("Account settings", 200, ACCOUNT_PAGE)],
	["GET /billing", page("Billing")],
	["GET /onboarding", page("Where do you want your notes?")],
]);

interface Person {
	userId: string;
	email: string;
	github: string;
}

interface Grant {
	scope: string;
	role: string;
}

/** Whoever sent the request, with what they may open. */
export interface Visitor {
	user: Person | null;
	/** What is shared with them. */
	grants: readonly Grant[];
	body: () => Promise<Record<string, unknown>>;
}

interface DeskOptions {
	owner: Person;
	vaultId: string;
	/** The cookie that stands for the session. */
	sessionCookie: string;
	subscription: SubscriptionDesk;
}

export function cookie(name: string, value: string, attributes = ""): string {
	return `${name}=${value}; Path=/; SameSite=Lax${attributes}`;
}

/** Where a form leads once it has done its work. */
function seeOther(
	location: string,
	headers: OutgoingHttpHeaders = {},
): FrontAnswer {
	return { status: 303, headers: { location, ...headers } };
}

function vaultNameOf(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const name = value.trim();
	const fits = name.length > 0 && name.length <= MAX_NAME_LENGTH;
	return fits && !/[\r\n]|https?:/u.test(name) ? name : null;
}

/** What someone may do in a vault shared with them, by the strongest thing they were given. */
function accessOf(grants: readonly Grant[]) {
	return {
		kind: grants.some(({ scope }) => scope === "*") ? "member" : "guest",
		role: grants.some(({ role }) => role === "editor") ? "editor" : "viewer",
	};
}

export class AccountDesk {
	private readonly options: DeskOptions;
	/** The vault the owner has at the moment; null for none. */
	ownVaultId: string | null;
	private vaultName = VAULT_NAME;
	/** Null when the plan sets no limit. */
	historyMonths: number | null = HISTORY_MONTHS;
	/** How many deleted notes the vault server lists at once; null for as many as it does itself. */
	deletedNotesPart: number | null = null;

	constructor(options: DeskOptions) {
		this.options = options;
		this.ownVaultId = options.vaultId;
	}

	reset(): void {
		this.ownVaultId = this.options.vaultId;
		this.vaultName = VAULT_NAME;
		this.historyMonths = HISTORY_MONTHS;
		this.deletedNotesPart = null;
	}

	/** An address of the vault server, with the size of a part where it lists deleted notes. */
	inParts(path: string): string {
		if (this.deletedNotesPart === null) return path;
		if (!/^\/v1\/deleted(?:\?|$)/u.test(path)) return path;
		return `${path}${path.includes("?") ? "&" : "?"}limit=${this.deletedNotesPart}`;
	}

	private get vaultAddress(): string {
		return `/api/vaults/${this.ownVaultId}`;
	}

	/** The answer to `route` ("GET /api/account"), or null when another part of the front has it. */
	async answer(route: string, visitor: Visitor): Promise<FrontAnswer | null> {
		const own = PAGES.get(route);
		if (own) return own;
		if (route === "POST /auth/signout") return this.signOut();
		if (route === "POST /account/vault/delete") return this.deleteVault();
		if (!/^[A-Z]+ \/api\/(?:account|vaults\/)/u.test(route)) return null;
		if (!visitor.user) return refusal(401, "unauthorized");
		return this.accountAnswer(route, visitor, visitor.user);
	}

	private async accountAnswer(
		route: string,
		visitor: Visitor,
		user: Person,
	): Promise<FrontAnswer> {
		const isOwner = user.userId === this.options.owner.userId;
		if (route === "GET /api/account")
			return this.account(user, isOwner, isOwner ? 0 : visitor.grants.length);
		if (isOwner) return this.ownerAnswer(route, visitor);
		const known =
			route === `GET ${this.vaultAddress}` && visitor.grants.length > 0;
		return known
			? this.describe(accessOf(visitor.grants))
			: refusal(404, "not_found");
	}

	private async ownerAnswer(
		route: string,
		visitor: Visitor,
	): Promise<FrontAnswer> {
		if (route === `GET ${this.vaultAddress}`)
			return this.describe({ kind: "owner", role: "editor" });
		if (route === `PATCH ${this.vaultAddress}`)
			return this.rename(await visitor.body());
		if (route === "GET /api/vaults/export/zip") return this.zip();
		return refusal(404, "not_found");
	}

	private account(
		{ userId, email, github }: Person,
		isOwner: boolean,
		shared: number,
	): FrontAnswer {
		const name = isOwner ? OWNER_NAME : null;
		const body = {
			user: { id: userId, name, email, github },
			vault: isOwner ? this.ownVault() : null,
			// The subscription goes on without a vault.
			billing: isOwner ? this.options.subscription.billing : null,
			shared,
		};
		return json(200, body, { "set-cookie": cookie(ACCOUNT_COOKIE, userId) });
	}

	/** The vault as everyone who can open it knows it. */
	vault() {
		return { id: this.ownVaultId, name: this.vaultName };
	}

	private ownVault() {
		if (this.ownVaultId === null) return null;
		return {
			...this.vault(),
			kind: "cloud",
			historyMonths: this.historyMonths,
		};
	}

	private describe(access: ReturnType<typeof accessOf>): FrontAnswer {
		return json(200, {
			vault: this.vault(),
			owner: { ...this.options.owner, name: OWNER_NAME },
			access,
			readOnly: this.options.subscription.readOnly,
			historyMonths: this.historyMonths,
		});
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
		return seeOther("/login", { "set-cookie": cookies });
	}

	private deleteVault(): FrontAnswer {
		this.ownVaultId = null;
		return seeOther(DELETED);
	}
}
