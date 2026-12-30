import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	setAccountCookie,
} from "./account.testUtils";
import { rememberAccount, rememberedAccount } from "./accountMemory";

beforeEach(() => {
	openHostedFront();
	setAccountCookie("u_nora");
});

afterEach(() => {
	vi.restoreAllMocks();
	leaveHostedFront();
});

it("forgets an account that has changed when the change can't be remembered", () => {
	rememberAccount(NORA);
	vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
		throw new Error("full");
	});
	rememberAccount({ ...NORA, vault: null });
	expect(rememberedAccount()).toBeNull();
});
