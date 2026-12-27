/**
 * Whether Tolaria's hosted front served this page. Only that front has accounts, sharing and
 * billing behind the page's own origin (`docs/web/hosted-api.md`); the app and any other vault
 * server have none of it.
 */
export function isHostedFront(): boolean {
	if (typeof window === "undefined") return false;
	return (window as { TOLARIA_HOSTED?: unknown }).TOLARIA_HOSTED === true;
}
