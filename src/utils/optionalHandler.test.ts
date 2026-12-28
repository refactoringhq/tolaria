import { describe, expect, it } from "vitest";
import { optionalHandler } from "./optionalHandler";

describe("optionalHandler", () => {
	const handler = () => undefined;

	it("passes the handler on when what it leads to is there", () => {
		expect(optionalHandler(() => undefined, handler)).toBe(handler);
		expect(optionalHandler(true, handler)).toBe(handler);
	});

	it("leaves the action out otherwise", () => {
		expect(optionalHandler(undefined, handler)).toBeUndefined();
		expect(optionalHandler(false, handler)).toBeUndefined();
	});
});
