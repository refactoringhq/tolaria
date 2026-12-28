import type { SeatQuote, ShareInvitation } from "./invitationRecords";

/** Invitations and the price of a seat as the hosted front end answers them (TOL-638). */

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Noon, so that a day more or less is the day before or after in every time zone. */
export const NOW = new Date(2026, 11, 27, 12).getTime();

/** An invitation to a note, emailed yesterday. */
export function invitation(
	changes: Partial<ShareInvitation> = {},
): ShareInvitation {
	return {
		id: "i_1",
		scope: "notes/plan.md",
		title: "The plan",
		role: "editor",
		email: "iris@example.com",
		github: null,
		url: "https://front.test/invites/i_1.key",
		createdAt: NOW - DAY_MS,
		sentAt: NOW - DAY_MS,
		expiresAt: NOW + 13 * DAY_MS,
		...changes,
	};
}

/** The same for someone who is only known by their GitHub username. */
export function onGitHub(
	changes: Partial<ShareInvitation> = {},
): ShareInvitation {
	return invitation({ id: "i_2", email: null, github: "iris", ...changes });
}

/** A second seat on a yearly plan that is already paid. */
export function seatQuote(changes: Partial<SeatQuote> = {}): SeatQuote {
	return {
		seats: 2,
		paidSeats: 1,
		amount: 19_200,
		currentAmount: 9_600,
		amountDue: 4_812,
		currency: "usd",
		interval: "year",
		trialEnd: null,
		...changes,
	};
}
