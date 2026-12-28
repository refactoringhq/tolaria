import { describe, expect, it } from "vitest";
import type { AccountBilling } from "../../lib/account/accountTypes";
import { billingDetail } from "./billingDetail";

const TRIAL: AccountBilling = {
	status: "trialing",
	plan: "cloud",
	interval: "year",
	seats: 1,
	trialEnd: Date.UTC(2027, 0, 9, 12),
	cancelAtPeriodEnd: false,
	nextCharge: { amount: 9_600, currency: "usd" },
	nextPaymentAttempt: null,
	readOnly: false,
	endedAt: null,
	deleteAfter: null,
};
const ENDED_AT = Date.UTC(2027, 0, 23, 12);

describe("the plan's state next to Billing", () => {
	it.each<[string, Partial<AccountBilling>]>([
		["Trial ends Jan 9", {}],
		["Cloud", { status: "active" }],
		["Pro", { status: "active", plan: "pro" }],
		["Payment failed", { status: "past_due" }],
		["Ended Jan 23", { status: "ended", endedAt: ENDED_AT }],
	])("is %s", (text, change) => {
		expect(billingDetail({ ...TRIAL, ...change }, "en")).toBe(text);
	});

	it.each<Partial<AccountBilling>>([{ trialEnd: null }, { status: "ended" }])(
		"is left out without its day: %j",
		(change) => {
			expect(billingDetail({ ...TRIAL, ...change }, "en")).toBeNull();
		},
	);

	it("has its day as the app's language writes it", () => {
		expect(billingDetail(TRIAL, "it-IT")).toContain("9 gen");
	});
});
