import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
	stubFront,
} from "./account.testUtils";
import {
	getVaultDescription,
	refreshVaultDescription,
	resetVaultDescriptionForTests,
	subscribeVaultDescription,
} from "./vaultDescription";

const OWNER = {
	userId: "u_nora",
	name: "Nora Lindqvist",
	email: null,
	github: null,
};
const NOTES = {
	name: "Notes",
	owner: null,
	readOnly: null,
	historyMonths: null,
};
const NOTES_ANSWER = {
	"https://front.test/v1/vault": () =>
		Response.json({ vault: { name: "Notes" } }),
};

beforeEach(resetVaultDescriptionForTests);

afterEach(() => {
	leaveHostedFront();
	resetVaultDescriptionForTests();
});

describe("the vault on screen", () => {
	it("is someone else's, with its owner", async () => {
		openHostedFront("/vaults/v_nora/");
		const vault = { id: "v_nora", name: "Workshops" };
		stubFront({
			"/api/vaults/v_nora": () => Response.json({ vault, owner: OWNER }),
		});
		const changed = vi.fn();
		const leave = subscribeVaultDescription(changed);

		await refreshVaultDescription();

		expect(getVaultDescription()).toEqual({
			name: "Workshops",
			owner: OWNER,
			readOnly: null,
			historyMonths: null,
		});
		expect(changed).toHaveBeenCalled();
		leave();
	});

	it("is named by the vault server where there are no accounts", async () => {
		openHostedFront();
		const fetch = stubFront(NOTES_ANSWER);

		await refreshVaultDescription();

		expect(getVaultDescription()).toEqual(NOTES);
		expect(fetch.mock.calls[0]?.[1]?.headers).toEqual({
			authorization: "Bearer via-front",
		});
	});

	it("is known at once the next time", async () => {
		openHostedFront();
		stubFront(NOTES_ANSWER);
		await refreshVaultDescription();
		resetVaultDescriptionForTests();

		expect(getVaultDescription()?.name).toBe("Notes");
	});

	it("is known at once as one that can only be read", async () => {
		openHostedFront("/vaults/v_nora/");
		const vault = { id: "v_nora", name: "Workshops" };
		const readOnly = { since: 1, until: 2 };
		stubFront({
			"/api/vaults/v_nora": () =>
				Response.json({ vault, owner: OWNER, readOnly }),
		});
		await refreshVaultDescription();
		resetVaultDescriptionForTests();

		expect(getVaultDescription()?.readOnly).toEqual({ until: 2 });
	});

	it("keeps its name when the server can't be asked", async () => {
		openHostedFront();
		stubFront(NOTES_ANSWER);
		await refreshVaultDescription();
		stubFront({});
		await refreshVaultDescription();

		expect(getVaultDescription()).toEqual(NOTES);
	});

	it("is the note a public link opens, with who shares it", async () => {
		openHostedFront("/links/abc.def/");
		const about = { path: "budget.md", title: "Budget", role: "viewer" };
		stubFront({
			"/links/abc.def/about": () =>
				Response.json({ ...about, owner: { name: "Nora Lindqvist" } }),
		});

		await refreshVaultDescription();

		const owner = { ...OWNER, userId: "" };
		expect(getVaultDescription()).toEqual({
			name: "Budget",
			owner,
			readOnly: null,
			historyMonths: null,
		});
	});

	it("names nobody for a link whose owner has no name", async () => {
		openHostedFront("/links/abc.def/");
		const about = { title: "Budget", owner: { name: null } };
		stubFront({ "/links/abc.def/about": () => Response.json(about) });

		await refreshVaultDescription();

		expect(getVaultDescription()).toEqual({
			name: "Budget",
			owner: null,
			readOnly: null,
			historyMonths: null,
		});
	});

	it("keeps nothing about a public link in this browser", async () => {
		openHostedFront("/links/abc.def/");
		const about = { title: "Budget", owner: { name: null } };
		stubFront({ "/links/abc.def/about": () => Response.json(about) });
		await refreshVaultDescription();
		resetVaultDescriptionForTests();

		expect(getVaultDescription()).toBeNull();
		expect(JSON.stringify({ ...localStorage })).not.toContain("abc.def");
	});

	it("has no name on this computer or on demo data", async () => {
		const fetch = stubFront({});
		const leave = subscribeVaultDescription(() => {});
		await refreshVaultDescription();
		leave();

		expect(getVaultDescription()).toBeNull();
		expect(fetch).not.toHaveBeenCalled();
	});
});
