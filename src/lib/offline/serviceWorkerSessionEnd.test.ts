import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	entriesCacheKey,
	keptVault,
	noteKeptVault,
} from "../../../packages/collab-client/src/entriesCache";
import { NO_ACCOUNT, NORA } from "../account/account.testUtils";
import type { Account } from "../account/accountTypes";
import { stubIndexedDb } from "./fakeIndexedDb.testUtils";
import { shellCacheName } from "./offlineCachePolicy";
import { outboxPrefix } from "./offlineEditDatabase";
import {
	asAccount,
	createWorker,
	NOTE_URL,
	navigation,
	ORIGIN,
	VERSION,
} from "./serviceWorker.testUtils";

const OMAR: Account = {
	...NO_ACCOUNT,
	user: { id: "u_omar", name: "Omar", email: null, github: "omar" },
};

let databases: ReturnType<typeof stubIndexedDb>;

const listings = () => [...databases("tolaria-entries").keys()];
const unsent = () => [...databases("tolaria-offline-edits").values()];

/** What one person's visit to a vault leaves in this browser; the vault is their own at the origin. */
function keepSomething({ account = "", baseUrl = ORIGIN }): void {
	const vault = { baseUrl, account };
	databases("tolaria-entries").set(entriesCacheKey(vault), []);
	databases("tolaria-offline-edits").set(`${outboxPrefix(vault)}a.md`, account);
}

/** A front that says in turn whose session it is: an account, or the status it answers with. */
function frontWhere(sessions: (Account | number)[]) {
	const answers = [...sessions];
	return async ({ url }: Request) => {
		if (!url.endsWith("/api/account")) return new Response("Logged out");
		const next = answers.shift() ?? 500;
		return typeof next === "number"
			? new Response("{}", { status: next })
			: Response.json(next);
	};
}

/** Nora has used the app here; then a form of the front is sent while the front says this. */
async function sendForm(path: string, sessions: (Account | number)[]) {
	const worker = createWorker();
	await worker.lifecycle("install");
	await worker.request(asAccount(NOTE_URL, "via-front:u_nora"));
	worker.setNetwork(frontWhere(sessions));
	const answer = await worker.request(navigation(`${ORIGIN}${path}`, "POST"));
	expect(await answer?.text()).toBe("Logged out");
	return worker;
}

beforeEach(() => {
	databases = stubIndexedDb();
	keepSomething({ account: "u_nora" });
	keepSomething({ account: "u_omar" });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("a form of the front that ends the session (TOL-646)", () => {
	it.each([
		["logging out", "/auth/signout", 401],
		["deleting the account", "/account/delete", 401],
		[
			"logging out behind a gate that still lets one in",
			"/auth/signout",
			NO_ACCOUNT,
		],
	])("takes that person's notes along after %s", async (_what, path, after) => {
		const worker = await sendForm(path, [NORA, after]);

		expect(await worker.caches.keys()).toEqual([]);
		expect(listings()).toEqual([]);
		expect(unsent()).toEqual(["u_omar"]);
	});

	it.each([
		["the session goes on", [NORA, NORA]],
		["the front can't say afterwards", [NORA, 503]],
		["it was over before", [401, 401]],
		["the front couldn't say before", [503, 401]],
	])("keeps everything when %s", async (_what, sessions) => {
		const worker = await sendForm("/account/delete", sessions);

		expect(await worker.caches.keys()).toHaveLength(2);
		expect(listings()).toHaveLength(2);
		expect(unsent()).toHaveLength(2);
	});

	it("takes the notes along when somebody else is logged in by then", async () => {
		await sendForm("/auth/signout", [NORA, OMAR]);
		expect(unsent()).toEqual(["u_omar"]);
	});

	it.each([
		[
			"a script's own request",
			new Request(`${ORIGIN}/auth/signout`, { method: "POST" }),
		],
		[
			"a script that deletes the vault",
			new Request(`${ORIGIN}/api/vaults`, { method: "DELETE" }),
		],
		["another form", navigation(`${ORIGIN}/account/name`, "POST")],
		[
			"another site's page",
			navigation("https://other.test/auth/signout", "POST"),
		],
	])("leaves %s alone", async (_what, request) => {
		const worker = createWorker();
		expect(await worker.request(request)).toBeNull();
		expect(worker.fetch).not.toHaveBeenCalled();
	});
});

describe("the form that deletes the vault (TOL-676)", () => {
	const SHARED = { account: "u_nora", baseUrl: `${ORIGIN}/vaults/v_9/` };
	const GONE: Account = { ...NORA, vault: null };
	const NEXT: Account = {
		...NORA,
		vault: { id: "v_next", name: "Next", kind: "cloud", historyMonths: null },
	};

	beforeEach(async () => {
		keepSomething(SHARED);
		await noteKeptVault("u_nora", "v_nora");
	});

	it.each([
		["nothing", GONE],
		["a new one", NEXT],
	])("takes its notes along when there is %s afterwards", async (_what, after) => {
		const worker = await sendForm("/account/vault/delete", [NORA, after]);

		expect(await worker.caches.keys()).toEqual([shellCacheName(VERSION)]);
		expect(await keptVault("u_nora")).toBeNull();
		expect(listings()).toEqual([
			entriesCacheKey({ baseUrl: ORIGIN, account: "u_omar" }),
			entriesCacheKey(SHARED),
		]);
		expect([...databases("tolaria-offline-edits").keys()]).toEqual([
			`${outboxPrefix({ baseUrl: ORIGIN, account: "u_omar" })}a.md`,
			`${outboxPrefix(SHARED)}a.md`,
		]);
	});

	it.each([
		["the vault is still there", [NORA, NORA]],
		["the front can't say afterwards", [NORA, 503]],
		["nobody is logged in afterwards", [NORA, 401]],
		["somebody else is logged in afterwards", [NORA, OMAR]],
		["there was no vault before", [GONE, NEXT]],
		["the front couldn't say before", [503, GONE]],
	])("keeps everything when %s", async (_what, sessions) => {
		const worker = await sendForm("/account/vault/delete", sessions);

		expect(await worker.caches.keys()).toHaveLength(2);
		expect(await keptVault("u_nora")).toBe("v_nora");
		expect(listings()).toHaveLength(4);
		expect(unsent()).toHaveLength(3);
	});
});
