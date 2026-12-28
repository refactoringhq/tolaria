import { vi } from "vitest";
import type { Account } from "./accountTypes";

/** Nora with a vault and a trial, as the front answers. */
export const NORA: Account = {
	user: {
		id: "u_nora",
		name: "Nora Lindqvist",
		email: "nora@example.com",
		github: "nora",
	},
	vault: {
		id: "v_nora",
		name: "Nora’s vault",
		kind: "cloud",
		historyMonths: 12,
	},
	billing: {
		status: "trialing",
		plan: "cloud",
		interval: "year",
		seats: 2,
		trialEnd: Date.UTC(2027, 0, 9, 12),
		cancelAtPeriodEnd: false,
		nextCharge: { amount: 19_200, currency: "usd" },
		nextPaymentAttempt: null,
		readOnly: false,
		endedAt: null,
		deleteAfter: null,
	},
	shared: 0,
};

/** Nora after the subscription ended; the vault can be read for another three months. */
export const ENDED: Account = {
	...NORA,
	billing: {
		status: "ended",
		plan: "cloud",
		interval: "year",
		seats: 2,
		trialEnd: null,
		cancelAtPeriodEnd: false,
		nextCharge: null,
		nextPaymentAttempt: null,
		readOnly: true,
		endedAt: Date.UTC(2027, 0, 23, 12),
		deleteAfter: Date.UTC(2027, 3, 23, 12),
	},
};

/** What a visitor gets whom only the network lets in. */
export const NO_ACCOUNT: Account = {
	user: null,
	vault: null,
	billing: null,
	shared: 0,
};

type HostedWindow = {
	TOLARIA_HOSTED?: boolean;
	TOLARIA_REMOTE_URL?: string;
	TOLARIA_REMOTE_TOKEN?: string;
};

/** The page as the hosted front serves it. */
export function openHostedFront(path = "/"): void {
	Object.assign(window as HostedWindow, {
		TOLARIA_HOSTED: true,
		TOLARIA_REMOTE_URL: "https://front.test",
		TOLARIA_REMOTE_TOKEN: "via-front",
	});
	window.history.replaceState(null, "", path);
}

export function leaveHostedFront(): void {
	const page = window as HostedWindow;
	delete page.TOLARIA_HOSTED;
	delete page.TOLARIA_REMOTE_URL;
	delete page.TOLARIA_REMOTE_TOKEN;
	window.history.replaceState(null, "", "/");
	localStorage.clear();
	setAccountCookie(null);
	vi.unstubAllGlobals();
}

/** What scripts read as the account cookie; null is a browser that never logged in. */
export function setAccountCookie(value: string | null): void {
	const cookies = value ? `tolaria-theme=light; tolaria_account=${value}` : "";
	vi.spyOn(document, "cookie", "get").mockReturnValue(cookies);
}

/** `fetch` with one answer per address; everything else is a 404. */
export function stubFront(answers: Record<string, () => Response>) {
	const known = new Map(Object.entries(answers));
	const missing = () => new Response("", { status: 404 });
	const fetch = vi.fn<
		(address: string, init?: RequestInit) => Promise<Response>
	>(async (address) => (known.get(address) ?? missing)());
	vi.stubGlobal("fetch", fetch);
	return fetch;
}
