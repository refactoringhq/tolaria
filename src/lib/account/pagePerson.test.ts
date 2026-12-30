import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
	setAccountCookie,
} from "./account.testUtils";
import {
	abandonPage,
	confirmPagePerson,
	forgetPage,
	isPersonHere,
	isStillTheirs,
	keepsNothing,
	onLoggedOut,
	pageAccount,
	resetPagePersonForTests,
} from "./pagePerson";

const assign = vi.fn();

/** The page loads in a browser with this account cookie. */
function openPageFor(cookie: string | null, path = "/"): void {
	openHostedFront(path);
	setAccountCookie(cookie);
	vi.stubGlobal("location", { ...window.location, pathname: path, assign });
	resetPagePersonForTests();
	pageAccount();
}

beforeEach(() => {
	assign.mockClear();
});

afterEach(() => {
	leaveHostedFront();
	resetPagePersonForTests();
});

describe("whose page this is", () => {
	it("is the account the browser had when the page loaded", () => {
		openPageFor("u_nora");
		expect(pageAccount()).toBe("u_nora");
		expect(isStillTheirs()).toBe(true);
		expect(assign).not.toHaveBeenCalled();
	});

	it("starts again once somebody else is logged in, and only once", () => {
		openPageFor("u_nora");
		setAccountCookie("u_tomas");

		expect(isStillTheirs()).toBe(false);
		expect(isStillTheirs()).toBe(false);
		expect(assign.mock.calls).toEqual([["/"]]);
	});

	it("leads to logging in after logging out in another tab", () => {
		openPageFor("u_nora");
		setAccountCookie("none");

		expect(isStillTheirs()).toBe(false);
		expect(assign.mock.calls).toEqual([["/login"]]);
	});

	it("stays the same person's when the cookie is gone", () => {
		openPageFor("u_nora");
		setAccountCookie(null);
		expect(isStillTheirs()).toBe(true);
	});

	it("is nobody's after logging out, so whoever logs in starts again", () => {
		openPageFor("none");
		expect(pageAccount()).toBeNull();
		expect(isStillTheirs()).toBe(true);

		setAccountCookie("u_tomas");
		expect(isStillTheirs()).toBe(false);
		expect(assign.mock.calls).toEqual([["/"]]);
	});

	it("is said by the front where the browser has no cookie yet", () => {
		openPageFor(null);
		setAccountCookie("u_nora");
		expect(isStillTheirs()).toBe(true);
		confirmPagePerson("u_nora");
		expect(pageAccount()).toBe("u_nora");

		confirmPagePerson("u_tomas");
		expect(pageAccount()).toBe("u_nora");
	});

	it("is nobody's when only the network let the visitor in", () => {
		openPageFor(null);
		confirmPagePerson(null);
		expect(pageAccount()).toBeNull();
		expect(isStillTheirs()).toBe(true);

		setAccountCookie("u_nora");
		expect(isStillTheirs()).toBe(false);
		expect(assign.mock.calls).toEqual([["/"]]);
	});

	it.each([
		["the person has logged out", "u_nora", "none", true],
		["somebody else has logged in", "u_nora", "u_tomas", false],
		["the cookie is gone", "u_nora", null, false],
		["nobody was logged in", "none", "none", false],
	])(
		"keeps nothing more once its person has logged out: %s",
		(_what, then, now, out) => {
			openPageFor(then);
			expect(keepsNothing()).toBe(false);
			setAccountCookie(now);
			expect(keepsNothing()).toBe(out);
		},
	);

	it("doesn't matter on a public link or another vault server", () => {
		openPageFor("u_nora", "/links/tok_1.sig/");
		expect(pageAccount()).toBeNull();
		setAccountCookie("u_tomas");
		expect(isStillTheirs()).toBe(true);
		expect(assign).not.toHaveBeenCalled();
	});
});

describe("a page whose person was logged out from another browser (TOL-677)", () => {
	it("is left once nothing of them is in this browser anymore", async () => {
		openPageFor("u_nora");
		let cleared = () => {};
		const clear = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					cleared = resolve;
				}),
		);
		onLoggedOut(clear);
		setAccountCookie("none");

		expect(isStillTheirs()).toBe(false);
		expect(isStillTheirs()).toBe(false);
		expect(clear).toHaveBeenCalledOnce();
		await Promise.resolve();
		expect(assign).not.toHaveBeenCalled();

		cleared();
		await vi.waitFor(() => expect(assign.mock.calls).toEqual([["/login"]]));
		expect(isStillTheirs()).toBe(false);
	});

	it.each([
		["somebody else has logged in", "u_nora", "u_tomas"],
		["nobody was logged in before", "none", "u_tomas"],
	])("keeps what is there when %s", (_what, then, now) => {
		openPageFor(then);
		const clear = vi.fn(async () => {});
		onLoggedOut(clear);
		setAccountCookie(now);

		expect(isStillTheirs()).toBe(false);
		expect(clear).not.toHaveBeenCalled();
		expect(assign.mock.calls).toEqual([["/"]]);
	});

	it("isn't cleared a second time while its person logs out here", () => {
		openPageFor("u_nora");
		const clear = vi.fn(async () => {});
		onLoggedOut(clear);
		abandonPage();
		setAccountCookie("none");

		expect(isStillTheirs()).toBe(false);
		expect(clear).not.toHaveBeenCalled();
		expect(assign).not.toHaveBeenCalled();
	});
});

describe("a page that is being left", () => {
	it("is nobody's until the person stays after all", () => {
		openPageFor("u_nora");
		const stay = abandonPage();
		setAccountCookie("none");
		expect(isStillTheirs()).toBe(false);
		expect(assign).not.toHaveBeenCalled();

		setAccountCookie("u_nora");
		stay();
		expect(isStillTheirs()).toBe(true);
	});

	it("still keeps what is typed, in case the person stays", () => {
		openPageFor("u_nora");
		abandonPage();
		expect(keepsNothing()).toBe(false);
	});

	it("keeps and sends nothing while what it shows is forgotten here", () => {
		openPageFor("u_nora");
		const stay = forgetPage();
		expect(keepsNothing()).toBe(true);
		expect(isPersonHere()).toBe(false);
		expect(isStillTheirs()).toBe(false);
		expect(assign).not.toHaveBeenCalled();

		stay();
		expect(keepsNothing()).toBe(false);
		expect(isStillTheirs()).toBe(true);
	});
});
