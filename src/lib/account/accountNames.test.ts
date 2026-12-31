import { describe, expect, it } from "vitest";
import { publicName, shownName } from "./accountNames";

const ADA = {
	id: "u_ada",
	name: "Ada Lovelace",
	email: "ada@example.com",
	github: "ada",
};

describe("how a person is named", () => {
	it("uses the first name there is", () => {
		expect(shownName(ADA)).toBe("Ada Lovelace");
		expect(shownName({ ...ADA, name: null })).toBe("@ada");
		expect(shownName({ ...ADA, name: null, github: null })).toBe(
			"ada@example.com",
		);
		expect(
			shownName({ userId: "u_ada", name: null, email: null, github: null }),
		).toBe("u_ada");
	});

	it("never shows an address to the other people in a note", () => {
		expect(publicName(ADA)).toBe("Ada Lovelace");
		expect(publicName({ ...ADA, name: null })).toBe("ada");
		expect(publicName({ ...ADA, name: null, github: null })).toBe("ada");
		expect(
			publicName({ ...ADA, name: null, github: null, email: null }),
		).toBeNull();
	});
});
