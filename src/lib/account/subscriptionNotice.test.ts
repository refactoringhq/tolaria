import { afterEach, describe, expect, it, vi } from "vitest";
import { ENDED, NORA } from "./account.testUtils";
import type { AccountBilling } from "./accountTypes";
import {
	closeTrialNotice,
	isTrialNews,
	subscriptionNoticeOf,
	trialNoticeClosedAt,
} from "./subscriptionNotice";

const HOUR_MS = 3_600_000;
const NOON = new Date(2027, 0, 6, 12).getTime();
const TRIAL_END = new Date(2027, 0, 9, 18).getTime();

function billing(change: Partial<AccountBilling>): AccountBilling {
	return { ...(NORA.billing as AccountBilling), ...change };
}

afterEach(() => {
	localStorage.clear();
	vi.restoreAllMocks();
});

describe("what the app says about the plan", () => {
	it.each<[string, number, number | null]>([
		["four days before", new Date(2027, 0, 5, 23).getTime(), null],
		["three days before", new Date(2027, 0, 6, 1).getTime(), 3],
		["the evening before", new Date(2027, 0, 8, 23).getTime(), 1],
		["the same morning", new Date(2027, 0, 9, 1).getTime(), 0],
		["once it is over", TRIAL_END, null],
	])("counts a trial's days as people do: %s", (_when, now, daysLeft) => {
		const notice = subscriptionNoticeOf(billing({ trialEnd: TRIAL_END }), now);
		expect(notice).toEqual(
			daysLeft === null ? null : { kind: "trial", daysLeft },
		);
	});

	it.each<[string, Partial<AccountBilling>, string | null]>([
		["nothing while it is paid", { status: "active" }, null],
		["nothing about a trial without an end", { trialEnd: null }, null],
		["that a payment failed", { status: "past_due" }, "failed"],
		["that it ended", ENDED.billing ?? {}, "ended"],
		[
			"that it ended, whatever the state is called",
			{ status: "past_due", readOnly: true },
			"ended",
		],
	])("is %s", (_what, change, kind) => {
		expect(subscriptionNoticeOf(billing(change), NOON)?.kind ?? null).toBe(
			kind,
		);
	});
});

describe("a closed notice about the trial", () => {
	it("stays away until the last 24 hours, and then only until it is closed again", () => {
		const lastDay = TRIAL_END - 24 * HOUR_MS;
		expect(isTrialNews(TRIAL_END, null, NOON)).toBe(true);
		expect(isTrialNews(TRIAL_END, NOON, NOON + HOUR_MS)).toBe(false);
		expect(isTrialNews(TRIAL_END, NOON, lastDay)).toBe(true);
		expect(isTrialNews(TRIAL_END, lastDay, lastDay + HOUR_MS)).toBe(false);
	});

	it("is remembered in this browser", () => {
		expect(trialNoticeClosedAt()).toBeNull();
		closeTrialNotice(NOON);
		expect(trialNoticeClosedAt()).toBe(NOON);
	});

	it("is back with the next visit where nothing can be stored", () => {
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("full");
		});
		closeTrialNotice(NOON);
		expect(trialNoticeClosedAt()).toBeNull();
	});
});
