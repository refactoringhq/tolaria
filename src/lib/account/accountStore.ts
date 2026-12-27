import { isPublicLinkPage } from "../sharing/sharedVaultLocation";
import { AccountError, readAccount } from "./accountApi";
import {
	forgetAccount,
	rememberAccount,
	rememberedAccount,
} from "./accountMemory";
import type { Account } from "./accountTypes";
import {
	AFTER_STARTUP_MS,
	askNothing,
	keepFresh,
	listenersOf,
} from "./freshness";
import { isHostedFront } from "./hostedFront";

/**
 * Who uses this page, with their vault and plan (TOL-634). What this browser remembers is shown
 * at once and corrected by the front's answer; a failed read keeps what was known.
 *
 * A public link's page has no account, whoever is logged in to this browser: the note shows its
 * reader to others as a link visitor, so the page never says otherwise (TOL-637).
 */
export interface AccountState {
	/**
	 * `off` where there are no accounts, `unknown` until something is known. `logged_out` once
	 * the session ended: `account` then still says who it was.
	 */
	status: "off" | "unknown" | "ready" | "logged_out";
	account: Account | null;
}

const OFF: AccountState = { status: "off", account: null };
const UNKNOWN: AccountState = { status: "unknown", account: null };

let state: AccountState | null = null;
let reading: Promise<void> | null = null;
/** Bumped by every change made here, so a read that started before one never undoes it. */
let generation = 0;
const listeners = listenersOf(() =>
	hasAccounts()
		? keepFresh(refreshAccount, getAccount().account ? AFTER_STARTUP_MS : 0)
		: askNothing(),
);

function hasAccounts(): boolean {
	return isHostedFront() && !isPublicLinkPage();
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
	// Nothing to remember about a visitor without an account.
	if (account.user) rememberAccount(account);
	publish({ status: "ready", account });
}

async function read(): Promise<void> {
	const started = generation;
	try {
		const account = await readAccount();
		if (started === generation) adopt(account);
	} catch (error) {
		const loggedOut =
			error instanceof AccountError && error.code === "logged_out";
		if (loggedOut && started === generation)
			publish({ status: "logged_out", account: getAccount().account });
	}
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

/** The own vault's name as just saved. */
export function renameOwnVault(name: string): void {
	const { status, account } = getAccount();
	if (!account?.vault) return;
	const renamed = { ...account, vault: { ...account.vault, name } };
	generation += 1;
	rememberAccount(renamed);
	publish({ status, account: renamed });
}

/** The person logged out on this page. */
export function leaveAccount(): void {
	generation += 1;
	forgetAccount();
	publish({ status: "logged_out", account: null });
}

/** Tests only. */
export function resetAccountForTests(next: AccountState | null = null): void {
	generation += 1;
	state = next;
	reading = null;
	listeners.notify();
}
