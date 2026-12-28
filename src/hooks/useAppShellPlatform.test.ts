import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
	setAccountCookie,
	stubFront,
} from "../lib/account/account.testUtils";
import { resetAccountForTests } from "../lib/account/accountStore";
import { useAppShellPlatform } from "./useAppShellPlatform";

/** What the live editor gets to work with. */
function liveNotes() {
	return renderHook(() => useAppShellPlatform()).result.current;
}

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
});

describe("the live editor's connection", () => {
	it("needs a server", () => {
		const { vaultBackend, webShell } = liveNotes();
		expect(vaultBackend).toBeNull();
		expect(webShell).toBe(false);
	});

	it("takes the end of a session for no answer, never for a refusal (TOL-639)", async () => {
		openHostedFront("/");
		setAccountCookie("u_nora");
		resetAccountForTests();
		const over = () => new Response("", { status: 401 });
		stubFront({
			"https://front.test/v1/files/bread.md": over,
			"/api/account": over,
		});

		const opening = liveNotes().vaultBackend?.collab?.openDoc("bread.md");
		await expect(opening).rejects.toThrow("The session has ended");
	});

	it("asks a server without accounts as it always did", async () => {
		openHostedFront("/");
		Object.assign(window, { TOLARIA_HOSTED: undefined });
		const fetch = vi.fn<typeof globalThis.fetch>(
			async () => new Response("", { status: 401 }),
		);
		vi.stubGlobal("fetch", fetch);

		const opening = liveNotes().vaultBackend?.collab?.openDoc("bread.md");
		await expect(opening).rejects.toMatchObject({ status: 401 });
		expect(fetch).toHaveBeenCalledOnce();
	});
});
