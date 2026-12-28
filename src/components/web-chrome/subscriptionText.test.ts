import { describe, expect, it } from "vitest";
import { ENDED, NORA } from "../../lib/account/account.testUtils";
import type { AccountBilling } from "../../lib/account/accountTypes";
import {
	endedText,
	failedText,
	memberText,
	type OwnPlan,
	trialText,
} from "./subscriptionText";

const TRIAL = NORA.billing as AccountBilling;
const ENDED_PLAN = ENDED as OwnPlan;
const UNTIL = Date.UTC(2027, 3, 23, 12);

describe("what a trial's last days say", () => {
	it.each<[number, string]>([
		[3, "Your trial ends in 3 days."],
		[1, "Your trial ends tomorrow."],
		[0, "Your trial ends today."],
	])("counts the days: %i", (daysLeft, start) => {
		expect(trialText(TRIAL, daysLeft, "en")).toBe(
			`${start} On January 9 your card is charged $192 for a year of Cloud (2 seats).`,
		);
	});

	it.each<[string, Partial<AccountBilling>]>([
		[
			"On January 9 your card is charged $96 for a year of Cloud.",
			{ seats: 1, nextCharge: { amount: 9_600, currency: "usd" } },
		],
		[
			"On January 9 your card is charged $30 for a month of Pro (2 seats).",
			{
				plan: "pro",
				interval: "month",
				nextCharge: { amount: 3_000, currency: "usd" },
			},
		],
		[
			"On January 9 your card is charged $10 for a month of Cloud.",
			{
				seats: 1,
				interval: "month",
				nextCharge: { amount: 1_000, currency: "usd" },
			},
		],
		["Your card is charged on January 9.", { nextCharge: null }],
		[
			"Nothing is charged, and the vault becomes read-only then.",
			{ cancelAtPeriodEnd: true, nextCharge: null },
		],
	])("says what comes then: %s", (end, change) => {
		expect(trialText({ ...TRIAL, ...change }, 1, "en")).toBe(
			`Your trial ends tomorrow. ${end}`,
		);
	});
});

describe("what a failed payment says", () => {
	it("names the next attempt where it is known", () => {
		const again = { ...TRIAL, nextPaymentAttempt: Date.UTC(2027, 0, 26, 12) };
		expect(failedText(again, "en")).toBe(
			"Payment failed. We’ll try your card again on January 26. Without a payment, the vault becomes read-only.",
		);
		expect(failedText(TRIAL, "en")).toBe(
			"Payment failed. Without a payment, the vault becomes read-only.",
		);
	});
});

describe("what an ended subscription says", () => {
	it("tells the owner since when, and until when", () => {
		expect(endedText(ENDED_PLAN, "en")).toBe(
			"Nora’s vault is read-only, because the subscription ended on January 23. It will be deleted on April 23.",
		);
	});

	it("tells the owner of a repository that it stays on GitHub", () => {
		const vault = { ...ENDED_PLAN.vault, kind: "github" } as const;
		expect(endedText({ ...ENDED_PLAN, vault }, "en")).toMatch(
			/It leaves Tolaria on April 23, and the repository stays on GitHub\.$/,
		);
	});

	it("claims no day that isn't known", () => {
		const billing = {
			...ENDED_PLAN.billing,
			endedAt: null,
			deleteAfter: null,
		};
		expect(endedText({ ...ENDED_PLAN, billing }, "en")).toBe(
			"Nora’s vault is read-only, because the subscription ended.",
		);
	});

	it("tells the others who can renew it", () => {
		const owner = {
			userId: "u_tomas",
			name: "Tomas Weber",
			email: null,
			github: null,
		};
		const garden = {
			name: "Garden",
			owner,
			readOnly: { until: UNTIL },
			historyMonths: 12,
		};
		expect(memberText(garden, "en")).toBe(
			"Garden is read-only, because its subscription ended. Tomas Weber can renew it. Until April 23 you can still read the notes.",
		);
		expect(
			memberText({ ...garden, owner: null, readOnly: { until: null } }, "en"),
		).toBe("Garden is read-only, because its subscription ended.");
	});
});
