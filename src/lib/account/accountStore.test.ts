import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NO_ACCOUNT,
	NORA,
	openHostedFront,
	setAccountCookie,
	stubFront,
} from "./account.testUtils";
import { rememberAccount } from "./accountMemory";
import {
	getAccount,
	isLoggedOut,
	leaveAccount,
	refreshAccount,
	renameOwnVault,
	resetAccountForTests,
	subscribeAccount,
} from "./accountStore";
import type { Account } from "./accountTypes";

const NORA_ANSWERS = { "/api/account": () => Response.json(NORA) };

beforeEach(() => {
	vi.useFakeTimers();
	openHostedFront();
	resetAccountForTests();
});

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
	vi.useRealTimers();
});

describe("who uses the page", () => {
	it("is nobody's business on another vault server", async () => {
		leaveHostedFront();
		const fetch = stubFront(NORA_ANSWERS);

		const leave = subscribeAccount(() => {});
		expect(getAccount()).toEqual({ status: "off", account: null });
		await refreshAccount();
		expect(vi.getTimerCount()).toBe(0);
		expect(fetch).not.toHaveBeenCalled();
		leave();
	});

	it("is asked once a part of the app shows it", async () => {
		const fetch = stubFront(NORA_ANSWERS);
		expect(getAccount().status).toBe("unknown");
		expect(fetch).not.toHaveBeenCalled();

		const changed = vi.fn();
		const leave = subscribeAccount(changed);
		await vi.advanceTimersByTimeAsync(0);

		expect(getAccount()).toEqual({ status: "ready", account: NORA });
		expect(changed).toHaveBeenCalled();
		leave();
	});

	it("is known at once the next time, and asked again after startup", async () => {
		rememberAccount(NORA);
		const renamed = { ...NORA, vault: { ...NORA.vault, name: "Workshops" } };
		const fetch = stubFront({ "/api/account": () => Response.json(renamed) });

		expect(getAccount()).toEqual({ status: "ready", account: NORA });
		const leave = subscribeAccount(() => {});
		await vi.advanceTimersByTimeAsync(1_000);
		expect(fetch).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(getAccount().account?.vault?.name).toBe("Workshops");
		leave();
	});

	it("is not remembered for someone else", () => {
		rememberAccount(NORA);
		setAccountCookie("u_tomas");
		expect(getAccount()).toEqual({ status: "unknown", account: null });
	});

	it("is not remembered after logging out", () => {
		rememberAccount(NORA);
		setAccountCookie("none");
		expect(getAccount()).toEqual({ status: "unknown", account: null });
	});

	it("can be a visitor without an account", async () => {
		stubFront({ "/api/account": () => Response.json(NO_ACCOUNT) });
		await refreshAccount();
		expect(getAccount()).toEqual({ status: "ready", account: NO_ACCOUNT });
	});

	it("stays as it was when the front can't answer", async () => {
		rememberAccount(NORA);
		stubFront({ "/api/account": () => new Response("", { status: 500 }) });
		await refreshAccount();
		expect(getAccount()).toEqual({ status: "ready", account: NORA });
	});

	it("is asked again when the person comes back, at most once a minute", async () => {
		const fetch = stubFront(NORA_ANSWERS);
		const leave = subscribeAccount(() => {});
		await vi.advanceTimersByTimeAsync(0);

		window.dispatchEvent(new Event("focus"));
		expect(fetch).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(61_000);
		window.dispatchEvent(new Event("focus"));
		expect(fetch).toHaveBeenCalledTimes(2);

		leave();
		await vi.advanceTimersByTimeAsync(61_000);
		window.dispatchEvent(new Event("focus"));
		expect(fetch).toHaveBeenCalledTimes(2);
	});
});

describe("a person without a vault", () => {
	const PRIYA: Account = { ...NORA, vault: null, billing: null };

	function openStart(account: Account, path = "/") {
		openHostedFront(path);
		const { search } = window.location;
		const assign = vi.fn();
		vi.stubGlobal("location", {
			...window.location,
			pathname: path,
			search,
			assign,
		});
		stubFront({ "/api/account": () => Response.json(account) });
		return assign;
	}

	it("starts with the notes shared with them", async () => {
		const assign = openStart({ ...PRIYA, shared: 2 });
		await refreshAccount();
		expect(assign).toHaveBeenCalledExactlyOnceWith("/shared");
	});

	it("starts a first vault when nothing was shared either", async () => {
		const assign = openStart(PRIYA);
		await refreshAccount();
		expect(assign).toHaveBeenCalledExactlyOnceWith("/onboarding");
	});

	it("is asked about at once, and led on only by the front's answer", async () => {
		rememberAccount({ ...PRIYA, shared: 2 });
		const assign = openStart(NORA);

		const leave = subscribeAccount(() => {});
		await vi.advanceTimersByTimeAsync(0);

		expect(getAccount().account).toEqual(NORA);
		expect(assign).not.toHaveBeenCalled();
		leave();
	});

	it.each(["/shared", "/vaults/v_9/"])("stays at %s", async (path) => {
		const assign = openStart({ ...PRIYA, shared: 2 }, path);
		await refreshAccount();
		expect(assign).not.toHaveBeenCalled();
	});

	it("may be a visitor whom only the network lets in", async () => {
		const assign = openStart(NO_ACCOUNT);
		await refreshAccount();
		expect(assign).not.toHaveBeenCalled();
	});
});

describe("a session that has ended", () => {
	const assign = vi.fn();
	const OVER = { "/api/account": () => new Response("", { status: 401 }) };
	const OFFLINE = {
		"/api/account": () => {
			throw new TypeError("Failed to fetch");
		},
	};
	const BY_NETWORK = { "/api/account": () => Response.json(NO_ACCOUNT) };

	beforeEach(() => {
		assign.mockClear();
		setAccountCookie("u_nora");
		window.history.replaceState(null, "", "/?note=bread.md");
		const { pathname, search } = window.location;
		vi.stubGlobal("location", { ...window.location, pathname, search, assign });
		resetAccountForTests();
		rememberAccount(NORA);
	});

	it("leads to logging in and back when the page just opened", async () => {
		stubFront(OVER);
		await refreshAccount();

		expect(assign.mock.calls).toEqual([["/login?next=%2F%3Fnote%3Dbread.md"]]);
		expect(isLoggedOut()).toBe(false);
	});

	it.each([
		["the front answered before", NORA_ANSWERS],
		["the page was opened offline", OFFLINE],
	])("is told to whoever works in the page: %s", async (_when, before) => {
		stubFront(before);
		await refreshAccount();
		expect(isLoggedOut()).toBe(false);

		stubFront(OVER);
		await refreshAccount();
		expect(isLoggedOut()).toBe(true);
		expect(getAccount()).toEqual({ status: "logged_out", account: NORA });
		expect(assign).not.toHaveBeenCalled();
	});

	it("is over, too, when only the network still lets the person in", async () => {
		stubFront(NORA_ANSWERS);
		await refreshAccount();
		stubFront(BY_NETWORK);
		await refreshAccount();
		expect(getAccount()).toEqual({ status: "logged_out", account: NORA });
	});

	it("goes on once the same person has logged in again", async () => {
		stubFront(NORA_ANSWERS);
		await refreshAccount();
		stubFront(OVER);
		await refreshAccount();
		stubFront(NORA_ANSWERS);
		await refreshAccount();
		expect(getAccount()).toEqual({ status: "ready", account: NORA });
	});

	it("never goes on as somebody else", async () => {
		stubFront(NORA_ANSWERS);
		await refreshAccount();
		stubFront(OVER);
		await refreshAccount();

		const tomas = { ...NORA, user: { ...NORA.user, id: "u_tomas" } };
		stubFront({
			"/api/account": () => {
				setAccountCookie("u_tomas");
				return Response.json(tomas);
			},
		});
		await refreshAccount();
		expect(getAccount()).toEqual({ status: "logged_out", account: NORA });
		expect(assign.mock.calls).toEqual([["/"]]);
	});
});

describe("changes made in the app", () => {
	it("keeps a new vault name even when an older answer comes later", async () => {
		stubFront(NORA_ANSWERS);
		await refreshAccount();
		const late = refreshAccount();
		renameOwnVault("Workshops");
		await late;

		expect(getAccount().account?.vault?.name).toBe("Workshops");
		resetAccountForTests();
		expect(getAccount().account?.vault?.name).toBe("Workshops");
	});

	it("forgets the person who logs out", async () => {
		stubFront(NORA_ANSWERS);
		await refreshAccount();
		leaveAccount();

		expect(getAccount()).toEqual({ status: "unknown", account: null });
	});
});
