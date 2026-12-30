import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	setAccountCookie,
	stubFront,
} from "./account.testUtils";
import { accountFetch, LoggedOutError } from "./accountFetch";
import {
	getAccount,
	isLoggedOut,
	refreshAccount,
	resetAccountForTests,
} from "./accountStore";

const NOTE = "https://front.test/v1/files/bread.md";
const assign = vi.fn();

function openPageAt(path: string): void {
	openHostedFront(path);
	setAccountCookie("u_nora");
	vi.stubGlobal("location", { ...window.location, pathname: path, assign });
	resetAccountForTests();
}

/** The front as long as the session lasts; `answer` is what it says about the note. */
function front(answer: () => Response, account = () => Response.json(NORA)) {
	return stubFront({ [NOTE]: answer, "/api/account": account });
}

const over = () => new Response("", { status: 401 });
const away = () => new Response("", { status: 503 });

beforeEach(async () => {
	assign.mockClear();
	openPageAt("/");
	front(over);
	await refreshAccount();
});

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
	vi.useRealTimers();
});

describe("asking in the person's name", () => {
	it("passes answers on, refusals too", async () => {
		front(() => new Response("bread", { status: 200 }));
		await expect((await accountFetch(NOTE)).text()).resolves.toBe("bread");

		front(() => new Response("", { status: 403 }));
		await expect(accountFetch(NOTE)).resolves.toMatchObject({ status: 403 });
	});

	it("takes the end of the session for no answer, and then stops asking", async () => {
		const fetch = front(over, over);
		await expect(accountFetch(NOTE)).rejects.toThrow(LoggedOutError);
		await vi.waitFor(() => expect(isLoggedOut()).toBe(true));

		fetch.mockClear();
		await expect(accountFetch(NOTE)).rejects.toThrow(LoggedOutError);
		expect(fetch).not.toHaveBeenCalled();
	});

	it("goes on when the front says that the session is fine", async () => {
		front(over);
		await expect(accountFetch(NOTE)).rejects.toThrow(LoggedOutError);
		await refreshAccount();
		expect(getAccount()).toEqual({ status: "ready", account: NORA });

		front(() => new Response("bread"));
		await expect(accountFetch(NOTE)).resolves.toMatchObject({ status: 200 });
	});

	it("asks whether there still is a vault when it doesn't answer", async () => {
		const later = Date.now() + 11_000;
		const gone = { ...NORA, vault: null, shared: 2 };
		const fetch = front(away, () => Response.json(gone));
		await expect(accountFetch(NOTE)).resolves.toMatchObject({ status: 503 });
		// The front has just said so. Asking for every such answer could go on forever.
		expect(fetch).toHaveBeenCalledTimes(1);

		vi.useFakeTimers({ toFake: ["Date"], now: later });
		await expect(accountFetch(NOTE)).resolves.toMatchObject({ status: 503 });
		await vi.waitFor(() => expect(getAccount().account).toEqual(gone));
	});

	it("never asks as somebody else", async () => {
		const fetch = front(() => new Response("bread"));
		setAccountCookie("u_tomas");
		await expect(accountFetch(NOTE)).rejects.toThrow(LoggedOutError);
		expect(fetch).not.toHaveBeenCalled();
		expect(assign.mock.calls).toEqual([["/"]]);
	});

	it("doesn't use an answer meant for somebody else", async () => {
		front(() => {
			setAccountCookie("u_tomas");
			return new Response("Tomas’s bread");
		});
		await expect(accountFetch(NOTE)).rejects.toThrow(LoggedOutError);
	});
});

describe("pages without an account", () => {
	it("ask as before on a public link", async () => {
		openPageAt("/links/tok_1.sig/");
		front(over);
		await expect(accountFetch(NOTE)).resolves.toMatchObject({ status: 401 });
	});

	it("ask as before on another vault server", async () => {
		leaveHostedFront();
		resetAccountForTests();
		front(over);
		await expect(accountFetch(NOTE)).resolves.toMatchObject({ status: 401 });
	});
});
