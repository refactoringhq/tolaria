/** What the hosted front says about the person, their vault and their plan. Times are in ms. */

export interface AccountUser {
	id: string;
	name: string | null;
	email: string | null;
	github: string | null;
}

/** Someone as the front names them to others: a vault's owner, or a person it is shared with. */
export interface NamedPerson {
	userId: string;
	name?: string | null;
	email: string | null;
	github: string | null;
}

export interface OwnVault {
	id: string;
	name: string;
	/** Where the notes are kept: a repository on GitHub, or Tolaria Cloud. */
	kind: "github" | "cloud";
	/** How far back the plan keeps versions and deleted notes; null for all of them. */
	historyMonths: number | null;
}

/** What the app has words for; the front may answer with any state of Stripe's. */
export type BillingStatus = "trialing" | "active" | "past_due" | "ended";

/** What is charged for all seats together, before tax, in the currency's smallest unit. */
export interface Charge {
	amount: number;
	currency: string;
}

export interface AccountBilling {
	status: BillingStatus;
	plan: "cloud" | "pro";
	interval: "month" | "year";
	seats: number;
	trialEnd: number | null;
	/** The subscription runs out at its next date, and nothing more is charged. */
	cancelAtPeriodEnd: boolean;
	nextCharge: Charge | null;
	/** When a failed payment is tried again, where that is known. */
	nextPaymentAttempt: number | null;
	/** The subscription ended: the notes can be read and exported, and nothing else. */
	readOnly: boolean;
	endedAt: number | null;
	deleteAfter: number | null;
}

export interface Account {
	/** Null for a visitor the network lets in without an account. */
	user: AccountUser | null;
	vault: OwnVault | null;
	billing: AccountBilling | null;
	/** How many notes and vaults other people share with this person. */
	shared: number;
}

/** Nobody can change a vault once its owner's subscription has ended (TOL-640). */
export interface ReadOnlyVault {
	/** When it is deleted, or leaves Tolaria where its notes are kept on GitHub. */
	until: number | null;
}

/** A vault as the people who may open it know it; `owner` only for someone else's. */
export interface VaultDescription {
	name: string;
	owner: NamedPerson | null;
	readOnly: ReadOnlyVault | null;
	/** As for the own vault; null also where the server doesn't say, as one without accounts. */
	historyMonths: number | null;
}
