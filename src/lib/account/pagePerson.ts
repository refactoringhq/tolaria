import { accountCookie } from "./accountCookie";
import { openPage } from "./accountPages";
import { hasAccounts } from "./hostedFront";

/**
 * Whose page this is (TOL-639): the account this browser had when the page loaded. Everything the
 * page shows, keeps and sends is that person's. Logging in or out in another tab changes whose
 * session the page's requests go out with, so the page looks before and after each of them, and
 * never goes on for anybody else.
 */

/** Nobody is logged in: the cookie's word for it after logging out. */
export const NOBODY = "none";

/** An account's id, `none`, or null while neither the cookie nor the front said. */
let person: string | null | undefined;
let abandoned = false;
/** What the page shows is gone and is being taken out of this browser. */
let forgotten = false;

function owner(): string | null {
	if (person === undefined) person = hasAccounts() ? accountCookie() : null;
	return person;
}

/** The id of the account this page belongs to; null when it belongs to nobody that is known. */
export function pageAccount(): string | null {
	const id = owner();
	return id === NOBODY ? null : id;
}

/**
 * Under whose name this page keeps things on the device (TOL-646): the account's id, or `none`
 * while nobody is known. Null where there are no accounts to tell apart.
 */
export function deviceOwner(): string | null {
	return hasAccounts() ? (owner() ?? NOBODY) : null;
}

/** The front's word on who this is, where the browser had no cookie to say it. */
export function confirmPagePerson(id: string | null): void {
	if (owner() === null) person = id ?? NOBODY;
}

/**
 * Nothing of this page may be kept anymore: its person logged out, here or in another tab, or
 * the page itself is being forgotten.
 */
export function keepsNothing(): boolean {
	return forgotten || (pageAccount() !== null && accountCookie() === NOBODY);
}

/** Where somebody else's page leads: back to logging in, or to the start of the app. */
function wayOut(): "/" | "/login" | null {
	const then = owner();
	const now = then && accountCookie();
	if (!now || now === then) return null;
	return now === NOBODY ? "/login" : "/";
}

/**
 * Whether this page still belongs to whoever uses the browser. When it doesn't, it is left at
 * once: nothing of it may be shown to or sent as somebody else.
 */
export function isStillTheirs(): boolean {
	const exit = abandoned ? null : wayOut();
	if (exit) {
		abandoned = true;
		openPage(exit);
	}
	return !abandoned;
}

/** The same question without consequences: is whoever uses the browser still this page's person? */
export function isPersonHere(): boolean {
	return !abandoned && wayOut() === null;
}

/** The person is leaving this page: it sends nothing more. Answers how to take that back. */
export function abandonPage(): () => void {
	abandoned = true;
	return () => {
		abandoned = false;
	};
}

/**
 * What this page shows is gone (TOL-676): it sends nothing more, and keeps nothing either.
 * Answers how to take that back.
 */
export function forgetPage(): () => void {
	const stay = abandonPage();
	forgotten = true;
	return () => {
		forgotten = false;
		stay();
	};
}

/** Tests only: the page loads again. */
export function resetPagePersonForTests(): void {
	person = undefined;
	abandoned = false;
	forgotten = false;
}
