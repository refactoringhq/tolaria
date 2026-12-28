import { describe, expect, it } from "vitest";
import { seatQuote } from "../../lib/sharing/invitations.testUtils";
import { seatText } from "./seatText";

const TRIAL_END = new Date(2027, 0, 8, 12).getTime();

describe("what the owner agrees to before someone gets the entire vault", () => {
	it("names the seat, the new price and what is charged when they accept", () => {
		expect(seatText("iris@example.com", seatQuote(), "en")).toBe(
			"iris@example.com gets the entire vault as a member. When they accept, that adds 1 paid seat: 1 → 2 seats, $192 a year instead of $96. $48.12 is charged when they accept.",
		);
	});

	it("charges nothing during the trial, and says until when", () => {
		const quote = seatQuote({ amountDue: 0, trialEnd: TRIAL_END });
		expect(seatText("@iris", quote, "en")).toContain(
			"Nothing is charged before your trial ends on January 8.",
		);
	});

	it("counts everyone who is invited, and says so", () => {
		const quote = seatQuote({
			seats: 4,
			amount: 3_200,
			currentAmount: 800,
			amountDue: 2_400,
			interval: "month",
		});
		expect(seatText("@iris", quote, "en")).toBe(
			"@iris gets the entire vault as a member. With everyone else you’ve invited, that adds 3 paid seats as they accept: 1 → 4 seats, $32 a month instead of $8. $24 in total is charged as they accept.",
		);
	});

	it("knows currencies without cents", () => {
		const quote = seatQuote({ currency: "jpy", amount: 28_000 });
		expect(seatText("@iris", quote, "en")).toContain("¥28,000 a year");
	});
});
