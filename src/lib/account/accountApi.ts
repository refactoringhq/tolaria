import {
	accountOf,
	linkDescriptionOf,
	vaultDescriptionOf,
} from "./accountGuards";
import type { Account, OwnVault, VaultDescription } from "./accountTypes";

/**
 * The hosted front's account routes and vault names (TOL-634), on the page's own origin with
 * its session cookie. The contract is `docs/web/hosted-api.md`.
 */

export type AccountErrorCode =
	/** There is no session (any more). Nobody lost access to anything. */
	| "logged_out"
	| "invalid_request"
	| "not_found"
	/** The front doesn't have the route, or can't answer now. */
	| "unavailable"
	| "failed";

export class AccountError extends Error {
	readonly code: AccountErrorCode;

	constructor(code: AccountErrorCode) {
		super(`The account request failed: ${code}`);
		this.name = "AccountError";
		this.code = code;
	}
}

/** The .zip of the person's own vault: an address to open, not to fetch. */
export const VAULT_ZIP = "/api/vaults/export/zip";

const ACCOUNT = "/api/account";
const SIGN_OUT = "/auth/signout";
const VAULT_ID = /^[A-Za-z0-9_-]{1,64}$/u;

const CODES = new Map<number, AccountErrorCode>([
	[400, "invalid_request"],
	[401, "logged_out"],
	[404, "not_found"],
	[503, "unavailable"],
]);

function errorOf(response: Response): AccountError {
	return new AccountError(CODES.get(response.status) ?? "failed");
}

interface FrontRequest extends RequestInit {
	path: string;
}

/** Any answer of the front; an error only where it can't be reached. */
function answerOf({ path, ...init }: FrontRequest): Promise<Response> {
	return fetch(path, {
		...init,
		credentials: "same-origin",
		cache: "no-store",
	}).catch(() => Promise.reject(new AccountError("failed")));
}

async function call(request: FrontRequest): Promise<unknown> {
	const headers = { "content-type": "application/json" };
	const response = await answerOf({ ...request, headers });
	if (!response.ok) throw errorOf(response);
	return response.json().catch(() => null);
}

function vaultAddress(vaultId: string): string {
	if (VAULT_ID.test(vaultId)) return `/api/vaults/${vaultId}`;
	throw new AccountError("invalid_request");
}

/** An answer of another shape comes from a server without these routes. */
function known<T>(answer: T | null): T {
	if (answer === null) throw new AccountError("unavailable");
	return answer;
}

/** The person, their vault and their plan. */
export async function readAccount(): Promise<Account> {
	return known(accountOf(await call({ path: ACCOUNT })));
}

/** The name and the owner of a vault this person may open. */
export async function readVaultDescription(
	vaultId: string,
): Promise<VaultDescription> {
	const vault = await call({ path: vaultAddress(vaultId) });
	return known(vaultDescriptionOf(vault));
}

/** The title of a public link's note, and who shares it. Asks without an account. */
export async function readLinkDescription(
	token: string,
): Promise<VaultDescription> {
	const path = `/links/${encodeURIComponent(token)}/about`;
	const about = await call({ path });
	return known(linkDescriptionOf(about));
}

/** Renames the own vault for everyone who can open it; resolves with the name as saved. */
export async function renameVault({
	id,
	name,
}: Pick<OwnVault, "id" | "name">): Promise<string> {
	const answer = await call({
		path: vaultAddress(id),
		method: "PATCH",
		body: JSON.stringify({ name }),
	});
	return known(vaultDescriptionOf(answer)).name;
}

/** Ends the session. The answer leads to the log-in page, which the caller opens itself. */
export function endSession(): Promise<void> {
	const signOut = answerOf({
		path: SIGN_OUT,
		method: "POST",
		redirect: "manual",
	});
	return signOut.then((answer) => {
		if (!answer.ok && answer.type !== "opaqueredirect") throw errorOf(answer);
	});
}
