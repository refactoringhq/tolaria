import type {
	Account,
	AccountBilling,
	AccountUser,
	BillingStatus,
	Charge,
	NamedPerson,
	OwnVault,
	ReadOnlyVault,
	VaultDescription,
} from "./accountTypes";

/**
 * Checks what the front, or this browser's memory of it, says about an account before the app
 * uses it. A part that isn't what it should be counts as missing.
 */

type Fields = Record<string, unknown>;

const NOTHING: Fields = {};

function fieldsOf(value: unknown): Fields {
	return typeof value === "object" && value !== null
		? (value as Fields)
		: NOTHING;
}

function textOf(value: unknown): string | null {
	return typeof value === "string" && value !== "" ? value : null;
}

function numberOf(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function addressesOf(fields: Fields) {
	return {
		name: textOf(fields.name),
		email: textOf(fields.email),
		github: textOf(fields.github),
	};
}

function accountUserOf(value: unknown): AccountUser | null {
	const fields = fieldsOf(value);
	const id = textOf(fields.id);
	return id ? { id, ...addressesOf(fields) } : null;
}

function namedPersonOf(value: unknown): NamedPerson | null {
	const fields = fieldsOf(value);
	const userId = textOf(fields.userId);
	return userId ? { userId, ...addressesOf(fields) } : null;
}

function ownVaultOf(value: unknown): OwnVault | null {
	const fields = fieldsOf(value);
	const id = textOf(fields.id);
	const name = textOf(fields.name);
	if (!id || !name) return null;
	return {
		id,
		name,
		kind: fields.kind === "github" ? "github" : "cloud",
		historyMonths: numberOf(fields.historyMonths),
	};
}

const BILLING_STATUSES = new Map<unknown, BillingStatus>([
	["trialing", "trialing"],
	["active", "active"],
	["past_due", "past_due"],
	["unpaid", "past_due"],
	["incomplete", "past_due"],
	["paused", "past_due"],
	["ended", "ended"],
	["canceled", "ended"],
	["incomplete_expired", "ended"],
]);

function chargeOf(value: unknown): Charge | null {
	const fields = fieldsOf(value);
	const amount = numberOf(fields.amount);
	const currency = textOf(fields.currency);
	return amount !== null && currency ? { amount, currency } : null;
}

function billingOf(value: unknown): AccountBilling | null {
	const fields = fieldsOf(value);
	const status = BILLING_STATUSES.get(fields.status);
	if (!status) return null;
	return {
		status,
		plan: fields.plan === "pro" ? "pro" : "cloud",
		interval: fields.interval === "month" ? "month" : "year",
		seats: numberOf(fields.seats) ?? 1,
		trialEnd: numberOf(fields.trialEnd),
		cancelAtPeriodEnd: fields.cancelAtPeriodEnd === true,
		nextCharge: chargeOf(fields.nextCharge),
		nextPaymentAttempt: numberOf(fields.nextPaymentAttempt),
		readOnly: fields.readOnly === true,
		endedAt: numberOf(fields.endedAt),
		deleteAfter: numberOf(fields.deleteAfter),
	};
}

/** Null when the answer isn't about an account at all: a front without these routes. */
export function accountOf(value: unknown): Account | null {
	const fields = fieldsOf(value);
	if (!("user" in fields)) return null;
	return {
		user: accountUserOf(fields.user),
		vault: ownVaultOf(fields.vault),
		billing: billingOf(fields.billing),
		shared: numberOf(fields.shared) ?? 0,
	};
}

function readOnlyOf(value: unknown): ReadOnlyVault | null {
	const fields = fieldsOf(value);
	return fields === NOTHING ? null : { until: numberOf(fields.until) };
}

/**
 * `{ vault: { name }, owner, readOnly, historyMonths }`, as the front answers; a vault server
 * without owners says the name only.
 */
export function vaultDescriptionOf(value: unknown): VaultDescription | null {
	const fields = fieldsOf(value);
	const name = textOf(fieldsOf(fields.vault).name);
	if (!name) return null;
	return {
		name,
		owner: namedPersonOf(fields.owner),
		readOnly: readOnlyOf(fields.readOnly),
		historyMonths: numberOf(fields.historyMonths),
	};
}

/**
 * What a public link says about its note: the title, and who shares it. Whoever opens a link
 * learns the owner's name at most, never their addresses.
 */
export function linkDescriptionOf(value: unknown): VaultDescription | null {
	const fields = fieldsOf(value);
	const title = textOf(fields.title);
	if (!title) return null;
	const name = textOf(fieldsOf(fields.owner).name);
	const owner = name ? { userId: "", name, email: null, github: null } : null;
	return { name: title, owner, readOnly: null, historyMonths: null };
}
