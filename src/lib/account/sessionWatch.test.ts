import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	setAccountCookie,
	stubFront,
} from "./account.testUtils";
import { getAccount, resetAccountForTests } from "./accountStore";
import { pageAccount } from "./pagePerson";
import { watchSession } from "./sessionWatch";

let fetch: ReturnType<typeof stubFront>;
let stop: () => void;

function show(visibility: DocumentVisibilityState): void {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
}

const comeBack = () => window.dispatchEvent(new Event("focus"));
const isBack = () =>
	vi.waitFor(() => expect(getAccount().status).toBe("ready"));

/** The page where Nora's session has ended, while the front would know her again. */
beforeEach(() => {
	vi.useFakeTimers();
	openHostedFront();
	setAccountCookie("u_nora");
	fetch = stubFront({ "/api/account": () => Response.json(NORA) });
	resetAccountForTests({ status: "logged_out", account: NORA });
	expect(pageAccount()).toBe("u_nora");
	stop = watchSession();
});

afterEach(() => {
	stop();
	resetAccountForTests();
	leaveHostedFront();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe("whether a session that ended is back (TOL-639)", () => {
	it("is asked when the person comes back to the page", async () => {
		comeBack();
		await isBack();
	});

	it("reaches a page nobody looks at from the tab where they log in", async () => {
		vi.useRealTimers();
		show("hidden");
		const other = new BroadcastChannel("tolaria-session");
		other.postMessage({ type: "logged-in", userId: "u_nora" });
		await isBack();
		other.close();
	});

	it("is asked now and then, but only while somebody looks", async () => {
		show("hidden");
		vi.advanceTimersByTime(60_000);
		expect(fetch).not.toHaveBeenCalled();

		show("visible");
		vi.advanceTimersByTime(30_000);
		expect(fetch).toHaveBeenCalledOnce();
		await isBack();
	});

	it("isn't a question while the session holds", () => {
		resetAccountForTests({ status: "ready", account: NORA });
		comeBack();
		vi.advanceTimersByTime(30_000);
		expect(fetch).not.toHaveBeenCalled();
	});

	it("isn't asked anymore once nobody shows it", () => {
		stop();
		comeBack();
		vi.advanceTimersByTime(30_000);
		expect(fetch).not.toHaveBeenCalled();
	});

	it("isn't a question on another vault server", () => {
		stop();
		leaveHostedFront();
		fetch = stubFront({});
		stop = watchSession();
		comeBack();
		vi.advanceTimersByTime(30_000);
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("a page whose person isn't logged in anymore (TOL-639)", () => {
	it.each([
		["somebody else has logged in", "u_tomas", "/"],
		["they have logged out in another tab", "none", "/login"],
	])("is left as soon as %s", (_what, cookie, address) => {
		const assign = vi.fn();
		vi.stubGlobal("location", { ...window.location, pathname: "/", assign });
		setAccountCookie(cookie);
		comeBack();
		expect(assign.mock.calls).toEqual([[address]]);
		expect(fetch).not.toHaveBeenCalled();
	});
});
