import { afterEach, describe, expect, it } from "vitest";
import {
	leaveHostedFront,
	NO_ACCOUNT,
	NORA,
	openHostedFront,
} from "../account/account.testUtils";
import { resetAccountForTests } from "../account/accountStore";
import { hasWebAddresses, noteAddress } from "./noteAddress";

const LINK = "/links/mFj2-XqK3_9sWbT1uYpQ0A.R8h_3-kd/";

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
});

describe("a note's address in a browser", () => {
	it("is there for the hosted version, not for the desktop app", () => {
		expect(hasWebAddresses()).toBe(false);
		openHostedFront();
		expect(hasWebAddresses()).toBe(true);
	});

	it("names the vault, because `/` is another one for everybody else", () => {
		openHostedFront("/?note=other.md");
		resetAccountForTests({ status: "ready", account: NORA });
		expect(noteAddress("recipes/sour dough.md")).toBe(
			`${window.location.origin}/vaults/v_nora/?note=recipes%2Fsour+dough.md`,
		);
	});

	it("stays in the vault someone else shared", () => {
		openHostedFront("/vaults/v_1/?note=other.md");
		resetAccountForTests({ status: "ready", account: NORA });
		expect(noteAddress("bread.md")).toBe(
			`${window.location.origin}/vaults/v_1/?note=bread.md`,
		);
	});

	it("is the public link itself for whoever came through one", () => {
		openHostedFront(`${LINK}?note=bread.md`);
		expect(noteAddress("bread.md")).toBe(`${window.location.origin}${LINK}`);
	});

	it("names only the note where there are no accounts", () => {
		openHostedFront("/?note=other.md");
		resetAccountForTests({ status: "ready", account: NO_ACCOUNT });
		expect(noteAddress("bread.md")).toBe(
			`${window.location.origin}/?note=bread.md`,
		);
	});
});
