import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	checkVaultAccess,
	getVaultAccess,
	isViewOnly,
	resetVaultAccessForTests,
} from "../sharing/vaultAccess";
import {
	leaveHostedFront,
	openHostedFront,
	stubFront,
} from "./account.testUtils";
import { watchSharedVault } from "./sharedVaultWatch";
import {
	getVaultDescription,
	refreshVaultDescription,
	resetVaultDescriptionForTests,
} from "./vaultDescription";

const ABOUT = "/api/vaults/v_nora";
const ACCESS = "https://front.test/vaults/v_nora/v1/vault";

/** The vault as the server knows it, until the test changes it. */
let subscribed = true;
let stop: () => void;

/** Long enough for everything that is asked at once to be answered. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));
const role = () => (subscribed ? "editor" : "viewer");
const requests = (fetch: ReturnType<typeof stubFront>, address: string) =>
	fetch.mock.calls.filter(([asked]) => asked === address).length;

function openVault(path: string) {
	openHostedFront(path);
	const remote = window as { TOLARIA_REMOTE_URL?: string };
	remote.TOLARIA_REMOTE_URL = "https://front.test/vaults/v_nora";
	return stubFront({
		[ABOUT]: () =>
			Response.json({
				vault: { id: "v_nora", name: "Workshops" },
				owner: { userId: "u_nora", name: "Nora", email: null, github: null },
				readOnly: subscribed ? null : { since: 1, until: 2 },
			}),
		[ACCESS]: () =>
			Response.json({
				access: { subject: "u_tomas", grants: [{ scope: "*", role: role() }] },
			}),
	});
}

beforeEach(() => {
	subscribed = true;
	resetVaultDescriptionForTests();
});

afterEach(() => {
	stop();
	leaveHostedFront();
	resetVaultDescriptionForTests();
	resetVaultAccessForTests();
});

describe("a shared vault whose subscription ends or is renewed (TOL-640)", () => {
	let fetch: ReturnType<typeof stubFront>;

	beforeEach(async () => {
		fetch = openVault("/vaults/v_nora/");
		resetVaultAccessForTests();
		stop = watchSharedVault();
		await Promise.all([checkVaultAccess(), settled()]);
		fetch.mockClear();
	});

	it("can't be edited any more once the page hears that it has ended", async () => {
		subscribed = false;
		await refreshVaultDescription();
		await vi.waitFor(() => expect(isViewOnly(getVaultAccess())).toBe(true));
	});

	it("says why as soon as editing is refused", async () => {
		subscribed = false;
		await checkVaultAccess();
		await vi.waitFor(() =>
			expect(getVaultDescription()?.readOnly).toEqual({ until: 2 }),
		);
	});

	it("can be edited again once it is renewed", async () => {
		subscribed = false;
		await checkVaultAccess();
		subscribed = true;
		await refreshVaultDescription();
		await vi.waitFor(() => expect(isViewOnly(getVaultAccess())).toBe(false));
		expect(getVaultDescription()?.readOnly).toBeNull();
	});

	it("asks nothing further while both agree", async () => {
		subscribed = false;
		await checkVaultAccess();
		await settled();
		expect(getVaultDescription()?.readOnly).not.toBeNull();
		expect(requests(fetch, ACCESS)).toBe(2);
		expect(requests(fetch, ABOUT)).toBe(1);
	});
});

it("leaves the own vault to the account", async () => {
	const fetch = openVault("/");
	stop = watchSharedVault();
	await refreshVaultDescription();
	expect(requests(fetch, ACCESS)).toBe(1);
	expect(requests(fetch, ABOUT)).toBe(0);
});
