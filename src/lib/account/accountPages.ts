/** The front's own pages the app leads to (`docs/web/hosted-api.md`). */
export type AccountPage =
	| "/"
	| "/account"
	| "/billing"
	| "/login"
	| "/onboarding"
	| "/shared"
	| "/signup";

/** Logging in again in a tab of its own, which then tells this one. */
export const LOG_IN_AGAIN = "/login?next=/auth/done";

/** Leaves the app for a page of the front, in this tab. */
export function openPage(address: AccountPage | `/login?${string}`): void {
	window.location.assign(address);
}

/** The log-in page, which then leads back to what is on screen now. */
export function openLogIn(): void {
	const { pathname, search } = window.location;
	openPage(`/login?${new URLSearchParams({ next: `${pathname}${search}` })}`);
}
