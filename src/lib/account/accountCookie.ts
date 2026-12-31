const NAME = "tolaria_account=";

/**
 * Whose session this browser has, as the front notes it for scripts: an account's id, `none`
 * after logging out, or null where the front never said (another server, no account).
 */
export function accountCookie(): string | null {
	const entry = document.cookie
		.split("; ")
		.find((cookie) => cookie.startsWith(NAME));
	return entry?.slice(NAME.length) || null;
}
