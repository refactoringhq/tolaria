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

export interface AccountBilling {
	status: BillingStatus;
	plan: "cloud" | "pro";
	seats: number;
	trialEnd: number | null;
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

/** A vault as the people who may open it know it; `owner` only for someone else's. */
export interface VaultDescription {
	name: string;
	owner: NamedPerson | null;
}
