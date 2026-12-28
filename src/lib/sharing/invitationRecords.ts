import { isNullableText, isShareBase } from "./shareListGuards";
import { isCount, isRecord, isWebUrl } from "./shareRecords";
import type { SharedRole } from "./vaultAccess";

/** Records of the share API about people who haven't joined yet (TOL-638): their invitations, and what another member costs. */

/** Someone who was invited and hasn't accepted yet. Times are in milliseconds. */
export interface ShareInvitation {
	id: string;
	/** `*` for the whole vault, or the path of one note. */
	scope: string;
	/** What the invitation calls the note or the vault. */
	title: string;
	role: SharedRole;
	/** Whom it is for: an email address or a GitHub username; the other one is null. */
	email: string | null;
	github: string | null;
	/** The link to send by hand: whoever opens it has to log in as the invited person. */
	url: string;
	createdAt: number;
	sentAt: number;
	expiresAt: number;
}

function namesOnePerson({ email, github }: Record<string, unknown>): boolean {
	const names = [email, github];
	return names.every(isNullableText) && names.filter(Boolean).length === 1;
}

export function isShareInvitation(value: unknown): value is ShareInvitation {
	if (!isRecord(value) || !isShareBase(value)) return false;
	const times = [value.createdAt, value.sentAt, value.expiresAt];
	return (
		namesOnePerson(value) &&
		typeof value.title === "string" &&
		isWebUrl(value.url) &&
		times.every(isCount)
	);
}

/** What another member of the whole vault costs, as the front end says before it invites them. */
export interface SeatQuote {
	/** The seats once everyone who is invited has joined, and those paid now. */
	seats: number;
	paidSeats: number;
	/** What each of the two costs per `interval`, in the currency's smallest unit. */
	amount: number;
	currentAmount: number;
	/** What is charged for the added seats as people accept; nothing in a trial. */
	amountDue: number;
	currency: string;
	interval: "month" | "year";
	/** When the trial ends, in milliseconds; null outside a trial. */
	trialEnd: number | null;
}

const CURRENCY = /^[a-z]{3}$/iu;
const INTERVALS = new Set<unknown>(["month", "year"]);

function isPriced(
	value: Record<string, unknown>,
): value is Record<string, unknown> & Omit<SeatQuote, "trialEnd"> {
	const {
		seats,
		paidSeats,
		amount,
		currentAmount,
		amountDue,
		currency,
		interval,
	} = value;
	const counts = [seats, paidSeats, amount, currentAmount, amountDue];
	return (
		counts.every(isCount) &&
		CURRENCY.test(String(currency)) &&
		INTERVALS.has(interval)
	);
}

function isTrialEnd(value: unknown): value is number | null {
	return value === null || isCount(value);
}

/** The price in the front end's answer, or null when any part of it can't be read: nobody agrees to an unknown price. */
export function seatQuoteOf(value: unknown): SeatQuote | null {
	if (!isRecord(value) || !isPriced(value)) return null;
	const {
		seats,
		paidSeats,
		amount,
		currentAmount,
		amountDue,
		currency,
		interval,
	} = value;
	const trialEnd = value.trialEnd ?? null;
	if (seats <= paidSeats || !isTrialEnd(trialEnd)) return null;
	return {
		seats,
		paidSeats,
		amount,
		currentAmount,
		amountDue,
		currency,
		interval,
		trialEnd,
	};
}
