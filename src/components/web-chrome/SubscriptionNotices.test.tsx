import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ENDED,
	leaveHostedFront,
	NORA,
	openHostedFront,
	stubFront,
} from "../../lib/account/account.testUtils";
import { trackSubscriptionNotice } from "../../lib/account/accountAnalytics";
import {
	getAccount,
	resetAccountForTests,
} from "../../lib/account/accountStore";
import type { Account, AccountBilling } from "../../lib/account/accountTypes";
import { resetVaultDescriptionForTests } from "../../lib/account/vaultDescription";
import { resetVaultAccessForTests } from "../../lib/sharing/vaultAccess";
import { SharedReadOnlyBanner } from "../sharing/SharedReadOnlyBanner";
import { SubscriptionNotices } from "./SubscriptionNotices";

vi.mock("../../lib/account/accountAnalytics", () => ({
	trackSubscriptionNotice: vi.fn(),
}));

/** Three days before Nora's trial ends. */
const NOW = Date.UTC(2027, 0, 6, 12);

const withBilling = (billing: Partial<AccountBilling>): Account => ({
	...NORA,
	billing: NORA.billing && { ...NORA.billing, ...billing },
});
const FAILED = withBilling({
	status: "past_due",
	trialEnd: null,
	nextPaymentAttempt: Date.UTC(2027, 0, 12, 12),
});

const onExport = vi.fn();
const notice = () => screen.queryByTestId("web-notice");

function open(account: Account) {
	resetAccountForTests({ status: "ready", account });
	return render(<SubscriptionNotices locale="en" onExport={onExport} />);
}

/** The person has been at the billing page and is back in this tab. */
const comeBack = () =>
	act(async () => {
		window.dispatchEvent(new Event("focus"));
	});

beforeEach(() => {
	vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
	openHostedFront();
	stubFront({});
});

afterEach(() => {
	vi.useRealTimers();
	resetAccountForTests();
	leaveHostedFront();
	resetVaultDescriptionForTests();
	resetVaultAccessForTests();
	vi.clearAllMocks();
});

describe("what the owner reads about the subscription (TOL-640)", () => {
	it.each<[string, Account]>([
		["a trial with weeks to go", withBilling({ trialEnd: NOW + 9e8 })],
		["a plan that is paid", withBilling({ status: "active", trialEnd: null })],
		["no plan at all", { ...NORA, billing: null }],
		["no vault", { ...ENDED, vault: null }],
	])("is nothing with %s", (_what, account) => {
		open(account);
		expect(notice()).toBeNull();
	});

	it("is when the trial ends and what it costs then", () => {
		open(NORA);
		expect(notice()).toHaveTextContent(
			"Your trial ends in 3 days. On January 9 your card is charged $192 for a year of Cloud (2 seats).",
		);
		expect(screen.getByRole("link", { name: "Manage plan" })).toHaveAttribute(
			"href",
			"/billing",
		);
		expect(trackSubscriptionNotice).toHaveBeenCalledExactlyOnceWith({
			kind: "trial",
		});
	});

	it("can be put away, until the trial's last day", async () => {
		const { unmount } = open(NORA);
		fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
		expect(notice()).toBeNull();
		unmount();

		open(NORA);
		expect(notice()).toBeNull();
		vi.setSystemTime(Date.UTC(2027, 0, 8, 13));
		await comeBack();
		expect(notice()).toHaveTextContent("Your trial ends tomorrow.");
	});

	it("is that a payment failed, with the way to another card", () => {
		open(FAILED);
		expect(notice()).toHaveTextContent("January 12");
		const button = screen.getByRole("button", { name: "Update card" });
		expect(button).toHaveAttribute("type", "submit");
		const form = button.closest("form");
		expect(form).toHaveAttribute("method", "post");
		expect(form).toHaveAttribute("action", "/api/billing/portal");
		expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
	});

	it("is that the vault can only be read, and until when", () => {
		open(ENDED);
		expect(notice()).toHaveTextContent("January 23");
		expect(notice()).toHaveTextContent("April 23");
		expect(screen.getByRole("link", { name: "Subscribe" })).toHaveAttribute(
			"href",
			"/billing",
		);
		fireEvent.click(screen.getByRole("button", { name: "Export" }));
		expect(onExport).toHaveBeenCalledOnce();
	});

	it("is gone as soon as they come back with a subscription", async () => {
		open(ENDED);
		const renewed = withBilling({ status: "active", trialEnd: null });
		stubFront({ "/api/account": () => Response.json(renewed) });
		await comeBack();
		await act(() =>
			vi.waitFor(() => expect(getAccount().account).toEqual(renewed)),
		);
		expect(notice()).toBeNull();
	});

	it("is nothing while they are logged out, which has its own notice", () => {
		resetAccountForTests({ status: "logged_out", account: ENDED });
		render(<SubscriptionNotices locale="en" onExport={onExport} />);
		expect(notice()).toBeNull();
	});
});

describe("what the members of the vault read (TOL-640)", () => {
	const access = {
		subject: "u_nora",
		grants: [{ scope: "*", role: "viewer" as const }],
	};
	const answer = (readOnly: object | null) =>
		stubFront({
			"/api/vaults/v_9": () =>
				Response.json({
					vault: { id: "v_9", name: "Workshops" },
					owner: { userId: "u_9", name: "Tomas", email: null, github: null },
					readOnly,
				}),
			"https://front.test/v1/vault": () => Response.json({ access }),
		});

	beforeEach(() => {
		openHostedFront("/vaults/v_9/");
		resetVaultAccessForTests({ kind: "shared", access });
	});

	it("is who can renew it, without a price or a button", async () => {
		answer({ since: 1, until: Date.UTC(2027, 3, 23, 12) });
		// Their own subscription has nothing to do with this vault.
		open(FAILED);
		await vi.waitFor(() => expect(notice()).toHaveTextContent("Tomas"));
		expect(notice()).toHaveTextContent("April 23");
		expect(notice()?.textContent).not.toContain("$");
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.queryByRole("link")).toBeNull();
		expect(trackSubscriptionNotice).toHaveBeenCalledExactlyOnceWith({
			kind: "member",
		});
	});

	it("is gone once the owner has renewed it and they come back", async () => {
		answer({ since: 1, until: null });
		open(NORA);
		await vi.waitFor(() => expect(notice()).not.toBeNull());
		answer(null);
		await comeBack();
		await vi.waitFor(() => expect(notice()).toBeNull());
	});

	it("takes the place of the line above a note that they may only view anyway", async () => {
		const line = () => screen.queryByTestId("shared-read-only-banner");
		answer({ since: 1, until: null });
		open(NORA);
		render(<SharedReadOnlyBanner path="a.md" />);
		await vi.waitFor(() => expect(notice()).not.toBeNull());
		expect(line()).toBeNull();
		answer(null);
		await comeBack();
		await vi.waitFor(() => expect(line()).toBeVisible());
	});
});
