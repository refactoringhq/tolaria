import { describe, expect, it } from "vitest";
import {
	dayText,
	joinSentences,
	moneyText,
	pastDayText,
} from "./localeFormats";

describe("amounts", () => {
	it.each<[string, number, string]>([
		["$192", 19_200, "usd"],
		["$7.40", 740, "usd"],
		["¥500", 500, "jpy"],
	])("are written in full only where needed: %s", (text, amount, currency) => {
		expect(moneyText({ amount, currency }, "en")).toBe(text);
	});
});

describe("days", () => {
	it("are written as the app's language does", () => {
		const day = new Date(2027, 0, 9, 12).getTime();
		expect(dayText(day, "en")).toBe("January 9");
		expect(dayText(day, "de-DE")).toBe("9. Januar");
	});

	it("name their year once it has passed", () => {
		const now = new Date(2026, 11, 28, 12);
		const day = new Date(2026, 11, 26, 12);
		expect(pastDayText(day, { now, locale: "en" })).toBe("December 26");
		expect(pastDayText(day, { now, locale: "it-IT" })).toBe("26 dicembre");

		const lastYear = new Date(2025, 11, 26, 12);
		expect(pastDayText(lastYear, { now, locale: "en" })).toBe(
			"December 26, 2025",
		);
	});
});

describe("sentences", () => {
	it("are one text, without the ones that aren't known", () => {
		expect(joinSentences(["One.", null, "Two."], "en")).toBe("One. Two.");
		expect(joinSentences(["一。", "二。"], "zh-CN")).toBe("一。二。");
	});
});
