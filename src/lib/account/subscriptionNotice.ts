import { APP_STORAGE_KEYS } from "../../constants/appStorage";
import type { AccountBilling } from "./accountTypes";

/**
 * What the app tells people about their plan (TOL-640), and since when. The front settles what
 * can be done; `billing.readOnly` alone says that the subscription has ended.
 */
export type SubscriptionNotice =
	| { kind: "trial"; daysLeft: number }
	| { kind: "failed" }
	| { kind: "ended" };

const DAY_MS = 86_400_000;
/** How many days before its end a trial is worth a notice. */
const SOON_DAYS = 3;
const CLOSED_KEY = APP_STORAGE_KEYS.trialNoticeClosed;

function midnight(time: number): number {
	return new Date(time).setHours(0, 0, 0, 0);
}

/** Days as people count them: what ends tonight ends today, however few hours that are. */
function daysUntil(end: number, now: number): number {
	return Math.round((midnight(end) - midnight(now)) / DAY_MS);
}

function trialNotice(
	trialEnd: number | null,
	now: number,
): SubscriptionNotice | null {
	if (trialEnd === null || trialEnd <= now) return null;
	const daysLeft = daysUntil(trialEnd, now);
	return daysLeft <= SOON_DAYS ? { kind: "trial", daysLeft } : null;
}

/** What the person has to know about their plan at the moment; null while all is well. */
export function subscriptionNoticeOf(
	billing: AccountBilling,
	now: number,
): SubscriptionNotice | null {
	if (billing.readOnly) return { kind: "ended" };
	if (billing.status === "past_due") return { kind: "failed" };
	return billing.status === "trialing"
		? trialNotice(billing.trialEnd, now)
		: null;
}

/** When the notice about the trial was closed in this browser; null when it wasn't. */
export function trialNoticeClosedAt(): number | null {
	try {
		return Number(localStorage.getItem(CLOSED_KEY)) || null;
	} catch {
		return null;
	}
}

export function closeTrialNotice(now: number): void {
	try {
		localStorage.setItem(CLOSED_KEY, String(now));
	} catch {
		// Without storage it is back with the next visit.
	}
}

/** A closed notice comes back once, for the trial's last 24 hours. */
export function isTrialNews(
	trialEnd: number,
	closedAt: number | null,
	now: number,
): boolean {
	const lastDay = trialEnd - DAY_MS;
	return closedAt === null || (now >= lastDay && closedAt < lastDay);
}
