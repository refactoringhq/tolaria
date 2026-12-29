import { AccountError, readAccount } from "./accountApi";
import {
	forgetAccount,
	rememberAccount,
	rememberedAccount,
} from "./accountMemory";
import { openLogIn } from "./accountPages";
import type { Account } from "./accountTypes";
import {
	AFTER_STARTUP_MS,
	askNothing,
	keepFresh,
	listenersOf,
} from "./freshness";
import { hasAccounts } from "./hostedFront";
import {
	abandonPage,
	confirmPagePerson,
	isStillTheirs,
	pageAccount,
	resetPagePersonForTests,
} from "./pagePerson";
import { belongsHere, goToStart } from "./startPage";

/**
 * Who uses this page, with their vault and plan (TOL-634). What this browser remembers is shown
 * at once and corrected by the front's answer; a failed read keeps what was known.
 *
 * The front also says when the session has ended (TOL-639). A page that opens without one leads
 * to logging in; a page somebody works in stays, and says so.
 */
export interface AccountState {
	/**
	 * `off` where there are no accounts, `unknown` until something is known. `logged_out` once
	 * the session ended under somebody who works here: `account` then still says who it was, if
	 * that was ever known.
	 */
	status: "off" | "unknown" | "ready" | "logged_out";
	account: Account | null;
}

const OFF: AccountState = { status: "off", account: null };
const UNKNOWN: AccountState = { status: "unknown", account: null };

let state: AccountState | null = null;
let reading: Promise<void> | null = null;
/** The front answered this page, or couldn't be reached: from then on somebody may work in it. */
let inUse = false;
/** Bumped by every change made here, so a read that started before one never undoes it. */
let generation = 0;
const listeners = listenersOf(() =>
	hasAccounts()
		? keepFresh(refreshAccount, firstQuestionAfter())
		: askNothing(),
);

/** What is remembered can stay on screen for a moment, unless it leads the person elsewhere. */
function firstQuestionAfter(): number {
	const { account } = getAccount();
	return account && belongsHere(account) ? AFTER_STARTUP_MS : 0;
}

function initialState(): AccountState {
	if (!hasAccounts()) return OFF;
	const account = rememberedAccount();
	return account ? { status: "ready", account } : UNKNOWN;
}

export function getAccount(): AccountState {
	state ??= initialState();
	return state;
}

function publish(next: AccountState): void {
	state = next;
	listeners.notify();
}

function adopt(account: Account): void {
	confirmPagePerson(account.user?.id ?? null);
	// Nothing to remember about a visitor without an account.
	if (account.user) rememberAccount(account);
	publish({ status: "ready", account });
	if (!belongsHere(account)) goToStart(account);
}

/** Whoever works in the page stays there and is told; a page that just opened has nothing to keep. */
function sayLoggedOut(): void {
	if (inUse) {
		publish({ status: "logged_out", account: getAccount().account });
		return;
	}
	abandonPage();
	openLogIn();
}

/** The account; null without a session, also where only the network let the page's person in. */
async function readSession(): Promise<Account | null> {
	try {
		const account = await readAccount();
		const lost = account.user === null && pageAccount() !== null;
		return lost ? null : account;
	} catch (error) {
		if (error instanceof AccountError && error.code === "logged_out")
			return null;
		throw error;
	}
}

function read(): Promise<void> {
	const started = generation;
	return readSession()
		.catch(() => undefined)
		.then((account) => {
			if (started === generation && isStillTheirs()) {
				if (account) adopt(account);
				if (account === null) sayLoggedOut();
			}
			inUse = true;
		});
}

/** Asks the front again, one read at a time. */
export function refreshAccount(): Promise<void> {
	if (!hasAccounts()) return Promise.resolve();
	reading ??= read().finally(() => {
		reading = null;
	});
	return reading;
}

export const subscribeAccount = listeners.subscribe;

/** The session has ended: nothing is sent until the person has logged in again. */
export function isLoggedOut(): boolean {
	return getAccount().status === "logged_out";
}

/** The front knows this person, and that they have no vault of their own to go to. */
export function hasNoVault(): boolean {
	const { status, account } = getAccount();
	return status === "ready" && account !== null && !account.vault;
}

/** Whether the own vault can only be read, because the person's subscription has ended (TOL-640). */
export function isOwnVaultReadOnly(): boolean {
	return getAccount().account?.billing?.readOnly ?? false;
}

/** The own vault's name as just saved. */
export function renameOwnVault(name: string): void {
	const { status, account } = getAccount();
	if (!account?.vault) return;
	const renamed = { ...account, vault: { ...account.vault, name } };
	generation += 1;
	rememberAccount(renamed);
	publish({ status, account: renamed });
}

/** The person logged out on this page, which leads away now. */
export function leaveAccount(): void {
	generation += 1;
	forgetAccount();
	publish(UNKNOWN);
}

/** Tests only. */
export function resetAccountForTests(next: AccountState | null = null): void {
	generation += 1;
	state = next;
	reading = null;
	inUse = false;
	resetPagePersonForTests();
	listeners.notify();
}
