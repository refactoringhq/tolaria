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
	leaveAccount,
	refreshAccount,
	renameOwnVault,
	resetAccountForTests,
	subscribeAccount,
} from "./accountStore";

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

	it("is still known when the session ended", async () => {
		rememberAccount(NORA);
		stubFront({ "/api/account": () => new Response("", { status: 401 }) });
		await refreshAccount();
		expect(getAccount()).toEqual({ status: "logged_out", account: NORA });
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

		expect(getAccount()).toEqual({ status: "logged_out", account: null });
		resetAccountForTests();
		expect(getAccount().status).toBe("unknown");
	});
});
