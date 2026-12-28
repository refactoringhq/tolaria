import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_STORAGE_KEYS } from "../../constants/appStorage";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	setAccountCookie,
	stubFront,
} from "./account.testUtils";
import { rememberAccount, rememberedAccount } from "./accountMemory";
import { openPage } from "./accountPages";
import { getAccount, resetAccountForTests } from "./accountStore";
import { logOut } from "./logOut";
import { isStillTheirs, pageAccount } from "./pagePerson";

const { clearOfflineData } = vi.hoisted(() => ({ clearOfflineData: vi.fn() }));
vi.mock("../offline/offlineMode", () => ({ clearOfflineData }));
vi.mock("./accountPages", () => ({ openPage: vi.fn() }));

beforeEach(() => {
	openHostedFront();
	rememberAccount(NORA);
	resetAccountForTests();
	clearOfflineData.mockReset().mockResolvedValue(undefined);
	vi.mocked(openPage).mockReset();
});

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
	vi.restoreAllMocks();
});

describe("logging out", () => {
	it("takes the person's notes out of this browser and opens the log-in page", async () => {
		stubFront({ "/auth/signout": () => new Response("") });
		await logOut();

		expect(clearOfflineData).toHaveBeenCalledOnce();
		expect(rememberedAccount()).toBeNull();
		expect(getAccount()).toEqual({ status: "unknown", account: null });
		expect(openPage).toHaveBeenCalledWith("/login");
	});

	it("forgets the person's settings and keeps how the app looks here (TOL-646)", async () => {
		localStorage.setItem(APP_STORAGE_KEYS.lastActiveNotePath, "diary.md");
		localStorage.setItem("tolaria:ai-workspace-sessions:v1", "{}");
		localStorage.setItem(APP_STORAGE_KEYS.theme, "dark");
		stubFront({ "/auth/signout": () => new Response("") });
		await logOut();
		expect(Object.keys(localStorage)).toEqual([APP_STORAGE_KEYS.theme]);
	});

	it("stops the page's requests before the session ends", async () => {
		const sending = vi.fn(() => isStillTheirs());
		stubFront({
			"/auth/signout": () => {
				sending();
				return new Response("");
			},
		});
		await logOut();
		expect(sending).toHaveReturnedWith(false);
	});

	it("knows whose notes to take out once the browser belongs to nobody", async () => {
		setAccountCookie("u_nora");
		clearOfflineData.mockImplementation(async () => {
			expect(pageAccount()).toBe("u_nora");
		});
		stubFront({
			"/auth/signout": () => {
				setAccountCookie("none");
				return new Response("");
			},
		});
		await logOut();
		expect(clearOfflineData).toHaveBeenCalledOnce();
		expect(vi.mocked(openPage).mock.calls).toEqual([["/login"]]);
	});

	it("never ends the session of somebody who logged in meanwhile", async () => {
		setAccountCookie("u_nora");
		expect(isStillTheirs()).toBe(true);
		setAccountCookie("u_omar");
		const fetch = stubFront({ "/auth/signout": () => new Response("") });
		await logOut();
		expect(fetch).not.toHaveBeenCalled();
		expect(vi.mocked(openPage).mock.calls).toEqual([["/"]]);
	});

	it("changes nothing while the front can't end the session", async () => {
		stubFront({ "/auth/signout": () => new Response("", { status: 500 }) });
		await expect(logOut()).rejects.toMatchObject({ code: "failed" });

		expect(clearOfflineData).not.toHaveBeenCalled();
		expect(rememberedAccount()).toEqual(NORA);
		expect(isStillTheirs()).toBe(true);
		expect(openPage).not.toHaveBeenCalled();
	});

	it("still leaves when a stored note can't be deleted", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		clearOfflineData.mockRejectedValue(new Error("no storage"));
		stubFront({ "/auth/signout": () => new Response("") });
		await logOut();
		expect(openPage).toHaveBeenCalledWith("/login");
	});
});
