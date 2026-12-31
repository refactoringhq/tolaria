import { afterEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NO_ACCOUNT,
	NORA,
	stubFront,
} from "./account.testUtils";
import {
	AccountError,
	endSession,
	readAccount,
	readVaultDescription,
	renameVault,
} from "./accountApi";

async function codeOf(promise: Promise<unknown>): Promise<string> {
	const error = await promise.then(
		() => null,
		(failure: unknown) => failure,
	);
	expect(error).toBeInstanceOf(AccountError);
	return (error as AccountError).code;
}

function answer(status: number, body: unknown = {}) {
	return () => Response.json(body, { status });
}

afterEach(leaveHostedFront);

describe("the account", () => {
	it("is the person with their vault and plan", async () => {
		const fetch = stubFront({ "/api/account": answer(200, NORA) });

		await expect(readAccount()).resolves.toEqual(NORA);
		expect(fetch.mock.calls[0]?.[1]).toMatchObject({
			credentials: "same-origin",
			cache: "no-store",
		});
	});

	it("leaves out what it can't use", async () => {
		stubFront({
			"/api/account": answer(200, {
				user: { id: "u_1", name: "", email: 7, github: "ada" },
				vault: { id: "v_1", name: "" },
				billing: { status: "brand_new" },
				shared: "many",
			}),
		});

		await expect(readAccount()).resolves.toEqual({
			...NO_ACCOUNT,
			user: { id: "u_1", name: null, email: null, github: "ada" },
		});
	});

	it.each<[string, unknown, unknown]>([
		[
			"in full",
			{ amount: 1_000, currency: "usd" },
			{ amount: 1_000, currency: "usd" },
		],
		["without a currency", { amount: 1_000 }, null],
		["not at all", undefined, null],
	])(
		"takes a next charge only as a whole: %s",
		async (_how, nextCharge, expected) => {
			const billing = { ...NORA.billing, nextCharge };
			stubFront({ "/api/account": answer(200, { ...NORA, billing }) });

			const account = await readAccount();
			expect(account.billing?.nextCharge).toEqual(expected);
		},
	);

	it.each([
		["past_due", "past_due"],
		["unpaid", "past_due"],
		["canceled", "ended"],
		["ended", "ended"],
	])("reads Stripe's %s as %s", async (status, expected) => {
		const billing = { ...NORA.billing, status };
		stubFront({ "/api/account": answer(200, { ...NORA, billing }) });

		const account = await readAccount();
		expect(account.billing?.status).toBe(expected);
	});

	it.each([
		[401, "logged_out"],
		[404, "not_found"],
		[503, "unavailable"],
		[500, "failed"],
	])("says what a %i means", async (status, code) => {
		stubFront({ "/api/account": answer(status) });
		expect(await codeOf(readAccount())).toBe(code);
	});

	it("isn't there when the server answers with something else", async () => {
		stubFront({ "/api/account": () => new Response("<html></html>") });
		expect(await codeOf(readAccount())).toBe("unavailable");
	});

	it("can't be read without a connection", async () => {
		vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
		expect(await codeOf(readAccount())).toBe("failed");
	});
});

describe("a vault's name", () => {
	const owner = {
		userId: "u_nora",
		name: "Nora Lindqvist",
		email: "nora@example.com",
		github: null,
	};

	it("comes with its owner, and with how far back its plan keeps notes", async () => {
		stubFront({
			"/api/vaults/v_nora": answer(200, {
				vault: { id: "v_nora", name: "Workshops" },
				owner,
				historyMonths: 12,
			}),
		});

		await expect(readVaultDescription("v_nora")).resolves.toEqual({
			name: "Workshops",
			owner,
			readOnly: null,
			historyMonths: 12,
		});
	});

	it("comes with the day until which an ended one can be read", async () => {
		const until = Date.UTC(2027, 3, 23);
		stubFront({
			"/api/vaults/v_nora": answer(200, {
				vault: { id: "v_nora", name: "Workshops" },
				readOnly: { since: 1, until },
			}),
			"/api/vaults/v_old": answer(200, {
				vault: { id: "v_old", name: "Old" },
				readOnly: {},
			}),
		});

		const ended = await readVaultDescription("v_nora");
		expect(ended?.readOnly).toEqual({ until });
		const undated = await readVaultDescription("v_old");
		expect(undated?.readOnly).toEqual({ until: null });
	});

	it("can be changed, and is then what the front saved", async () => {
		const fetch = stubFront({
			"/api/vaults/v_nora": answer(200, {
				vault: { id: "v_nora", name: "Workshops" },
			}),
		});

		await expect(
			renameVault({ id: "v_nora", name: " Workshops " }),
		).resolves.toBe("Workshops");
		expect(fetch.mock.calls[0]?.[1]).toMatchObject({
			method: "PATCH",
			body: JSON.stringify({ name: " Workshops " }),
		});
	});

	it("is never asked for under an address that isn't a vault's", async () => {
		const fetch = stubFront({});
		expect(await codeOf(readVaultDescription("../account"))).toBe(
			"invalid_request",
		);
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("logging out", () => {
	it("follows no redirect, since the app opens the log-in page itself", async () => {
		const redirect = { ok: false, status: 0, type: "opaqueredirect" };
		const fetch = vi.fn().mockResolvedValue(redirect);
		vi.stubGlobal("fetch", fetch);

		await expect(endSession()).resolves.toBeUndefined();
		expect(fetch).toHaveBeenCalledWith(
			"/auth/signout",
			expect.objectContaining({ method: "POST", redirect: "manual" }),
		);
	});

	it("fails when the front does", async () => {
		stubFront({ "/auth/signout": answer(500) });
		expect(await codeOf(endSession())).toBe("failed");
	});
});
