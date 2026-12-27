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

		expect(getVaultDescription()).toEqual({ name: "Workshops", owner: OWNER });
		expect(changed).toHaveBeenCalled();
		leave();
	});

	it("is named by the vault server where there are no accounts", async () => {
		openHostedFront();
		const fetch = stubFront(NOTES_ANSWER);

		await refreshVaultDescription();

		expect(getVaultDescription()).toEqual({ name: "Notes", owner: null });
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

	it("keeps its name when the server can't be asked", async () => {
		openHostedFront();
		stubFront(NOTES_ANSWER);
		await refreshVaultDescription();
		stubFront({});
		await refreshVaultDescription();

		expect(getVaultDescription()).toEqual({ name: "Notes", owner: null });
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
