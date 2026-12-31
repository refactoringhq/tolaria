import { type FrontAnswer, page, redirect, refusal } from "./shareFrontAnswers";
import { SEAT_PRICE } from "./shareFrontInvitations";

/**
 * The subscription behind the owner's vault in the stand-in front end (TOL-640), kept apart from
 * its routing in shareFront.ts. A test says how it is doing; the front answers as
 * docs/web/hosted-api.md has it:
 *
 * - `GET /api/account` and `GET /api/vaults/<id>` take `billing` and `readOnly` from here.
 * - Once it has ended everybody can only read the vault, its owner, too, and nothing more is shared.
 * - `POST /api/billing/portal` leads to a stand-in for Stripe's page about the card. As in the
 *   hosted front it only counts when it comes from one of the front's own pages.
 */

const DAY_MS = 86_400_000;
const TRIAL_DAYS = 14;
/** How long the vault can still be read after the end. */
const KEPT_DAYS = 90;
const STRIPE_PAGE = "/stripe";
export const STRIPE_TITLE = "Payment methods";
const ENDED = refusal(402, "subscription_ended");

/** `trial`: its first days, `trialEnding`: its last two, `failed`: a payment didn't go through. */
export type SubscriptionState =
	| "trial"
	| "trialEnding"
	| "active"
	| "failed"
	| "ended";

const CHARGE = { amount: SEAT_PRICE, currency: "usd" };
const RUNNING = {
	plan: "cloud",
	interval: "year",
	seats: 1,
	trialEnd: null,
	renewsAt: null,
	cancelAtPeriodEnd: false,
	nextCharge: CHARGE,
	nextPaymentAttempt: null,
	readOnly: false,
	endedAt: null,
	deleteAfter: null,
};

/** What `/api/account` says about a subscription that has been in this state since `since`. */
function billingOf(state: SubscriptionState, since: number) {
	const inDays = (days: number) => since + days * DAY_MS;
	switch (state) {
		case "trial":
			return { ...RUNNING, status: "trialing", trialEnd: inDays(TRIAL_DAYS) };
		case "trialEnding":
			return { ...RUNNING, status: "trialing", trialEnd: inDays(2) };
		case "active":
			return { ...RUNNING, status: "active", renewsAt: inDays(365) };
		case "failed":
			return { ...RUNNING, status: "past_due", nextPaymentAttempt: inDays(3) };
		case "ended":
			return {
				...RUNNING,
				status: "ended",
				nextCharge: null,
				readOnly: true,
				endedAt: since,
				deleteAfter: inDays(KEPT_DAYS),
			};
	}
}

/** What someone asks of the front, as far as it matters here. */
interface Request {
	/** "POST /api/shares" */
	route: string;
	/** The page it comes from, as the browser names it. */
	origin: string | undefined;
}

export class SubscriptionDesk {
	private state: SubscriptionState = "trial";
	private since = Date.now();
	private readonly ownOrigin: () => string;

	constructor(ownOrigin: () => string) {
		this.ownOrigin = ownOrigin;
	}

	set(state: SubscriptionState): void {
		this.state = state;
		this.since = Date.now();
	}

	get billing() {
		return billingOf(this.state, this.since);
	}

	get readOnly(): { since: number; until: number } | null {
		const { endedAt, deleteAfter } = this.billing;
		return endedAt === null || deleteAfter === null
			? null
			: { since: endedAt, until: deleteAfter };
	}

	/** What is left of somebody's rights. */
	limit<Grant extends { role: string }>(grants: readonly Grant[]): Grant[] {
		const ended = this.readOnly !== null;
		return grants.map((grant) =>
			ended ? { ...grant, role: "viewer" } : grant,
		);
	}

	/** The answer to everything that is about paying, or not allowed without it. */
	answer({ route, origin }: Request): FrontAnswer | null {
		if (route === `GET ${STRIPE_PAGE}`) return page(STRIPE_TITLE);
		if (route === "POST /api/billing/portal")
			return origin === this.ownOrigin()
				? redirect(STRIPE_PAGE)
				: refusal(403, "forbidden");
		const shares = /^(?:POST|PATCH) \/api\/(?:shares|links)/u.test(route);
		return shares && this.readOnly ? ENDED : null;
	}
}
