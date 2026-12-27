import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	stubFront,
} from "./account.testUtils";
import { rememberAccount, rememberedAccount } from "./accountMemory";
import { openPage } from "./accountPages";
import { getAccount, resetAccountForTests } from "./accountStore";
import { logOut } from "./logOut";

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
		expect(getAccount().status).toBe("logged_out");
		expect(openPage).toHaveBeenCalledWith("/login");
	});

	it("changes nothing while the front can't end the session", async () => {
		stubFront({ "/auth/signout": () => new Response("", { status: 500 }) });
		await expect(logOut()).rejects.toMatchObject({ code: "failed" });

		expect(clearOfflineData).not.toHaveBeenCalled();
		expect(rememberedAccount()).toEqual(NORA);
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
