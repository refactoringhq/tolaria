import { describe, expect, it } from "vitest";
import { isShareInvitation, seatQuoteOf } from "./invitationRecords";
import { invitation, onGitHub, seatQuote } from "./invitations.testUtils";

describe("an invitation in the front end's answer", () => {
	it("is for one person, by email or by GitHub username", () => {
		expect(isShareInvitation(invitation())).toBe(true);
		expect(isShareInvitation(onGitHub())).toBe(true);
		expect(isShareInvitation(invitation({ scope: "*", title: "" }))).toBe(true);
	});

	it.each([
		["nobody's name", { email: null }],
		["two names", { github: "iris" }],
		["a name that is no text", { email: 7 }],
		["a link that is no web address", { url: "javascript:alert(1)" }],
		["a role nobody can have", { role: "owner" }],
		["no title", { title: null }],
		["no day it ends", { expiresAt: undefined }],
	])("is left out with %s", (_what, changes) => {
		expect(isShareInvitation({ ...invitation(), ...changes })).toBe(false);
	});

	it("is left out when it is no record at all", () => {
		expect(isShareInvitation(null)).toBe(false);
		expect(isShareInvitation("i_1")).toBe(false);
	});
});

describe("the price of a seat in the front end's answer", () => {
	it("is read without what the app doesn't show", () => {
		expect(seatQuoteOf({ ...seatQuote(), plan: "pro" })).toEqual(seatQuote());
		const inTrial = seatQuote({ amountDue: 0, trialEnd: 1_798_000_000_000 });
		expect(seatQuoteOf(inTrial)).toEqual(inTrial);
	});

	it("needs no word about a trial there is not", () => {
		expect(seatQuoteOf({ ...seatQuote(), trialEnd: undefined })).toEqual(
			seatQuote(),
		);
	});

	it.each([
		["no amount", { amount: undefined }],
		["an amount that is no number", { amount: "192" }],
		["a negative amount", { amountDue: -1 }],
		["an unknown currency", { currency: "dollars" }],
		["an unknown interval", { interval: "week" }],
		["no seat to add", { seats: 1 }],
		["a trial without a day", { trialEnd: "soon" }],
	])("is not put up for confirmation with %s", (_what, changes) => {
		expect(seatQuoteOf({ ...seatQuote(), ...changes })).toBeNull();
	});

	it("is unknown without an answer", () => {
		expect(seatQuoteOf(null)).toBeNull();
	});
});
